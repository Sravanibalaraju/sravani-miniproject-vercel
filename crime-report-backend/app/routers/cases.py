from fastapi import APIRouter, HTTPException, Depends
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from pydantic import BaseModel
from typing import Optional, List
from datetime import datetime
from uuid import uuid4

from app.supabase_client import (
    get_user_supabase,
    get_service_supabase
)

router = APIRouter(prefix="/cases", tags=["Crime Cases"])

security = HTTPBearer()


# --------------------------------------------------
# AUTHENTICATION
# --------------------------------------------------

def get_authenticated_client(
    credentials: HTTPAuthorizationCredentials = Depends(security)
):
    token = credentials.credentials

    try:
        client = get_user_supabase(token)

        user_response = client.auth.get_user(token)
        user = user_response.user

        if not user:
            raise HTTPException(
                status_code=401,
                detail="Invalid login session. Please login again."
            )

        return client, user.id

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=401,
            detail=f"Authentication failed: {str(e)}"
        )


# --------------------------------------------------
# REQUEST MODELS
# --------------------------------------------------

class CaseCreate(BaseModel):
    case_number: Optional[str] = None
    title: str
    description: Optional[str] = None
    status: str = "registered"
    department_id: int
    opened_by: Optional[str] = None
    incident_date: Optional[datetime] = None
    incident_location: Optional[str] = None


class CaseUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    status: Optional[str] = None
    incident_date: Optional[datetime] = None
    incident_location: Optional[str] = None
    
class CaseAssignmentCreate(BaseModel):
    officer_id: str


# --------------------------------------------------
# GET ALL CASES
# --------------------------------------------------

@router.get("/")
def get_cases(auth=Depends(get_authenticated_client)):
    client, user_id = auth

    try:
        response = (
            client.table("cases")
            .select("*")
            .execute()
        )

        return response.data

    except Exception as e:
        raise HTTPException(
            status_code=400,
            detail=str(e)
        )


# --------------------------------------------------
# CREATE CASE
# --------------------------------------------------

@router.post("/")
def create_case(
    case: CaseCreate,
    auth=Depends(get_authenticated_client)
):
    client, user_id = auth

    try:
        profile_response = (
            client.table("profiles")
            .select(
                "id, role, department_id, approval_status, is_active"
            )
            .eq("id", user_id)
            .maybe_single()
            .execute()
        )

        profile = profile_response.data

        if not profile:
            raise HTTPException(
                status_code=403,
                detail="No profile found for this user."
            )

        if (
            not profile["is_active"]
            or profile["approval_status"] != "approved"
        ):
            raise HTTPException(
                status_code=403,
                detail="Your account is not approved or active."
            )

        if profile["role"] == "admin":
            pass

        elif profile["role"] == "senior_officer":
            if profile["department_id"] != case.department_id:
                raise HTTPException(
                    status_code=403,
                    detail="You can create cases only in your assigned department."
                )

        else:
            raise HTTPException(
                status_code=403,
                detail="Your role is not authorized to create cases."
            )

        service_client = get_service_supabase()

        case_data = case.model_dump(exclude_none=True)

        # Generate a unique case number
        case_number = f"CR-{uuid4().hex[:12].upper()}"

        case_data["case_number"] = case_number
        case_data["opened_by"] = user_id

        response = (
            service_client.table("cases")
            .insert(case_data)
            .execute()
        )

        print("CASE CREATED:", case_number)

        return {
            "message": "Case created successfully",
            "case_number": case_number,
            "data": response.data
        }

    except HTTPException:
        raise

    except Exception as e:
        print("CASE CREATION ERROR:", str(e))

        raise HTTPException(
            status_code=400,
            detail=f"Could not save case: {str(e)}"
        )


# --------------------------------------------------
# UPDATE CASE (EDIT)
# --------------------------------------------------

@router.put("/{case_id}")
def update_case(
    case_id: int,
    case: CaseUpdate,
    auth=Depends(get_authenticated_client)
):
    client, user_id = auth

    try:
        # Verify the logged-in user's profile
        profile_response = (
            client.table("profiles")
            .select("role, approval_status, is_active")
            .eq("id", user_id)
            .maybe_single()
            .execute()
        )

        profile = profile_response.data

        if not profile:
            raise HTTPException(
                status_code=403,
                detail="User profile not found."
            )

        if (
            not profile["is_active"]
            or profile["approval_status"] != "approved"
        ):
            raise HTTPException(
                status_code=403,
                detail="Your account is not approved or active."
            )

        if profile["role"] != "admin":
            raise HTTPException(
                status_code=403,
                detail="Only administrators can update cases."
            )

        # Prepare fields to update
        update_data = case.model_dump(exclude_unset=True)

        if not update_data:
            raise HTTPException(
                status_code=400,
                detail="No changes provided."
            )

        # Update using service-role client
        service_client = get_service_supabase()

        response = (
            service_client.table("cases")
            .update(update_data)
            .eq("case_id", case_id)
            .execute()
        )

        if not response.data:
            raise HTTPException(
                status_code=404,
                detail="Case not found."
            )

        print("CASE UPDATED:", case_id)

        return {
            "message": "Case updated successfully",
            "data": response.data
        }

    except HTTPException:
        raise

    except Exception as e:
        print("CASE UPDATE ERROR:", str(e))

        raise HTTPException(
            status_code=400,
            detail=f"Could not update case: {str(e)}"
        )


# --------------------------------------------------
# DELETE CASE
# --------------------------------------------------

@router.delete("/{case_id}")
def delete_case(
    case_id: int,
    auth=Depends(get_authenticated_client)
):
    client, user_id = auth

    try:
        # Verify the logged-in user's profile
        profile_response = (
            client.table("profiles")
            .select("role, approval_status, is_active")
            .eq("id", user_id)
            .maybe_single()
            .execute()
        )

        profile = profile_response.data

        if not profile:
            raise HTTPException(
                status_code=403,
                detail="User profile not found."
            )

        if (
            not profile["is_active"]
            or profile["approval_status"] != "approved"
        ):
            raise HTTPException(
                status_code=403,
                detail="Your account is not approved or active."
            )

        if profile["role"] != "admin":
            raise HTTPException(
                status_code=403,
                detail="Only administrators can delete cases."
            )

        service_client = get_service_supabase()

        response = (
            service_client.table("cases")
            .delete()
            .eq("case_id", case_id)
            .execute()
        )

        if not response.data:
            raise HTTPException(
                status_code=404,
                detail="Case not found."
            )

        print("CASE DELETED:", case_id)

        return {
            "message": "Case deleted successfully",
            "data": response.data
        }

    except HTTPException:
        raise

    except Exception as e:
        print("CASE DELETE ERROR:", str(e))

        raise HTTPException(
            status_code=400,
            detail=f"Could not delete case: {str(e)}"
        )

# --------------------------------------------------
# VIEW ASSIGNED OFFICERS FOR A CASE
# --------------------------------------------------

@router.get("/{case_id}/assignments")
def get_case_assignments(
    case_id: int,
    auth=Depends(get_authenticated_client)
):
    client, user_id = auth

    try:
        # Verify user is approved and active
        profile_response = (
            client.table("profiles")
            .select("role, approval_status, is_active")
            .eq("id", user_id)
            .maybe_single()
            .execute()
        )

        profile = profile_response.data

        if not profile or not profile["is_active"] or profile["approval_status"] != "approved":
            raise HTTPException(
                status_code=403,
                detail="Your account is not approved or active."
            )

        service_client = get_service_supabase()

        # Check whether case exists
        case_response = (
            service_client.table("cases")
            .select("case_id")
            .eq("case_id", case_id)
            .maybe_single()
            .execute()
        )

        if not case_response.data:
            raise HTTPException(status_code=404, detail="Case not found.")

        response = (
            service_client.table("case_assignments")
            .select("""
                assignment_id,
                case_id,
                officer_id,
                assigned_by,
                assigned_at,
                is_active,
                profiles:officer_id (
                    id,
                    full_name,
                    email,
                    role
                )
            """)
            .eq("case_id", case_id)
            .eq("is_active", True)
            .execute()
        )

        return response.data

    except HTTPException:
        raise
    except Exception as e:
        print("GET ASSIGNMENTS ERROR:", str(e))
        raise HTTPException(status_code=400, detail=str(e))


# --------------------------------------------------
# ASSIGN OFFICER TO CASE
# --------------------------------------------------

@router.post("/{case_id}/assignments")
def assign_officer(
    case_id: int,
    assignment: CaseAssignmentCreate,
    auth=Depends(get_authenticated_client)
):
    client, user_id = auth

    try:
        # Verify assigning user's profile
        profile_response = (
            client.table("profiles")
            .select("role, department_id, approval_status, is_active")
            .eq("id", user_id)
            .maybe_single()
            .execute()
        )

        assigner = profile_response.data

        if not assigner:
            raise HTTPException(status_code=403, detail="User profile not found.")

        if not assigner["is_active"] or assigner["approval_status"] != "approved":
            raise HTTPException(
                status_code=403,
                detail="Your account is not approved or active."
            )

        if assigner["role"] not in ["admin", "senior_officer"]:
            raise HTTPException(
                status_code=403,
                detail="Only administrators and senior officers can assign cases."
            )

        service_client = get_service_supabase()

        # Verify case exists and get its department
        case_response = (
            service_client.table("cases")
            .select("case_id, department_id")
            .eq("case_id", case_id)
            .maybe_single()
            .execute()
        )

        case = case_response.data

        if not case:
            raise HTTPException(status_code=404, detail="Case not found.")

        # Senior officers can assign cases only in their department
        if (
            assigner["role"] == "senior_officer"
            and assigner["department_id"] != case["department_id"]
        ):
            raise HTTPException(
                status_code=403,
                detail="You can assign officers only to cases in your department."
            )

        # Verify target officer
        officer_response = (
            service_client.table("profiles")
            .select("id, role, department_id, approval_status, is_active")
            .eq("id", assignment.officer_id)
            .maybe_single()
            .execute()
        )

        officer = officer_response.data

        if not officer:
            raise HTTPException(status_code=404, detail="Officer not found.")

        if (
            officer["role"] != "police_officer"
            or not officer["is_active"]
            or officer["approval_status"] != "approved"
        ):
            raise HTTPException(
                status_code=400,
                detail="Only approved and active police officers can be assigned."
            )

        if officer["department_id"] != case["department_id"]:
            raise HTTPException(
                status_code=400,
                detail="Officer and case must belong to the same department."
            )

        # Check whether this officer was previously assigned
        existing_response = (
            service_client.table("case_assignments")
            .select("*")
            .eq("case_id", case_id)
            .eq("officer_id", assignment.officer_id)
            .maybe_single()
            .execute()
        )

        existing_data = (
            getattr(existing_response, "data", None)
            if existing_response is not None
            else None
        )
        if isinstance(existing_data, list):
            existing = existing_data[0] if existing_data else None
        else:
            existing = existing_data

        if existing and existing["is_active"]:
            raise HTTPException(
                status_code=409,
                detail="This officer is already assigned to this case."
            )

        if existing:
            # Reactivate an earlier assignment
            response = (
                service_client.table("case_assignments")
                .update({
                    "is_active": True,
                    "assigned_by": user_id,
                    "assigned_at": datetime.utcnow().isoformat()
                })
                .eq("assignment_id", existing["assignment_id"])
                .execute()
            )
        else:
            # Create a new assignment
            response = (
                service_client.table("case_assignments")
                .insert({
                    "case_id": case_id,
                    "officer_id": assignment.officer_id,
                    "assigned_by": user_id,
                    "is_active": True
                })
                .execute()
            )

        if not response.data:
            raise HTTPException(
                status_code=400,
                detail="Could not assign officer."
            )

        return {
            "message": "Officer assigned successfully.",
            "data": response.data
        }

    except HTTPException:
        raise
    except Exception as e:
        import traceback
        print("ASSIGN OFFICER ERROR:", repr(e))
        traceback.print_exc()
        raise HTTPException(
            status_code=500,
            detail=f"Could not assign officer: {str(e)}"
        )


# --------------------------------------------------
# GET CASES ASSIGNED TO THE LOGGED-IN POLICE OFFICER
# --------------------------------------------------

@router.get("/my-assigned")
def get_my_assigned_cases(auth=Depends(get_authenticated_client)):
    client, user_id = auth

    try:
        profile_response = (
            client.table("profiles")
            .select("id, role, approval_status, is_active")
            .eq("id", user_id)
            .maybe_single()
            .execute()
        )
        profile = profile_response.data if profile_response else None

        if not profile or not profile.get("is_active") or profile.get("approval_status") != "approved":
            raise HTTPException(status_code=403, detail="Your account is not approved or active.")
        if profile.get("role") != "police_officer":
            raise HTTPException(status_code=403, detail="This endpoint is for police officers only.")

        service_client = get_service_supabase()
        if service_client is None:
            raise HTTPException(status_code=500, detail="Service database client is unavailable.")

        assignments_response = (
            service_client.table("case_assignments")
            .select("assignment_id, case_id, officer_id, assigned_at, cases:case_id (case_id, case_number, title, description, status, incident_date, incident_location)")
            .eq("officer_id", user_id)
            .eq("is_active", True)
            .execute()
        )

        results = []
        for item in (assignments_response.data or []):
            case = item.get("cases")
            if case:
                case["assignment_id"] = item.get("assignment_id")
                case["assigned_at"] = item.get("assigned_at")
                results.append(case)
        return results

    except HTTPException:
        raise
    except Exception as e:
        print("GET MY ASSIGNED CASES ERROR:", repr(e))
        raise HTTPException(status_code=500, detail=f"Could not load assigned cases: {str(e)}")


# --------------------------------------------------
# REMOVE OFFICER ASSIGNMENT
# --------------------------------------------------

@router.delete("/{case_id}/assignments/{assignment_id}")
def remove_officer_assignment(
    case_id: int,
    assignment_id: int,
    auth=Depends(get_authenticated_client)
):
    client, user_id = auth

    try:
        # Verify assigning user's profile
        profile_response = (
            client.table("profiles")
            .select("role, department_id, approval_status, is_active")
            .eq("id", user_id)
            .maybe_single()
            .execute()
        )

        profile = profile_response.data

        if not profile:
            raise HTTPException(status_code=403, detail="User profile not found.")

        if not profile["is_active"] or profile["approval_status"] != "approved":
            raise HTTPException(
                status_code=403,
                detail="Your account is not approved or active."
            )

        if profile["role"] not in ["admin", "senior_officer"]:
            raise HTTPException(
                status_code=403,
                detail="Only administrators and senior officers can remove assignments."
            )

        service_client = get_service_supabase()

        # Check case and department
        case_response = (
            service_client.table("cases")
            .select("case_id, department_id")
            .eq("case_id", case_id)
            .maybe_single()
            .execute()
        )

        case = case_response.data

        if not case:
            raise HTTPException(status_code=404, detail="Case not found.")

        if (
            profile["role"] == "senior_officer"
            and profile["department_id"] != case["department_id"]
        ):
            raise HTTPException(
                status_code=403,
                detail="You cannot manage assignments outside your department."
            )

        # Verify assignment belongs to this case
        assignment_response = (
            service_client.table("case_assignments")
            .select("assignment_id, is_active")
            .eq("assignment_id", assignment_id)
            .eq("case_id", case_id)
            .maybe_single()
            .execute()
        )

        existing = assignment_response.data

        if not existing or not existing["is_active"]:
            raise HTTPException(
                status_code=404,
                detail="Active assignment not found."
            )

        # Soft delete: preserve assignment history
        response = (
            service_client.table("case_assignments")
            .update({"is_active": False})
            .eq("assignment_id", assignment_id)
            .execute()
        )

        return {
            "message": "Officer assignment removed successfully.",
            "data": response.data
        }

    except HTTPException:
        raise
    except Exception as e:
        print("REMOVE ASSIGNMENT ERROR:", str(e))
        raise HTTPException(
            status_code=400,
            detail=f"Could not remove assignment: {str(e)}"
        )

class CaseProgressUpdate(BaseModel):
    status: str
    investigation_notes: Optional[str] = None


@router.patch("/{case_id}/progress")
def update_assigned_case_progress(
    case_id: int,
    progress: CaseProgressUpdate,
    auth=Depends(get_authenticated_client)
):
    client, user_id = auth

    try:
        # Verify logged-in officer
        profile_response = (
            client.table("profiles")
            .select("role, approval_status, is_active")
            .eq("id", user_id)
            .maybe_single()
            .execute()
        )

        profile = profile_response.data if profile_response else None

        if not profile or not profile.get("is_active") or profile.get("approval_status") != "approved":
            raise HTTPException(
                status_code=403,
                detail="Your account is not approved or active."
            )

        if profile.get("role") != "police_officer":
            raise HTTPException(
                status_code=403,
                detail="Only police officers can update investigation progress."
            )

        allowed_statuses = ["Pending", "Investigating", "Resolved", "Closed"]

        if progress.status not in allowed_statuses:
            raise HTTPException(
                status_code=400,
                detail=f"Status must be one of: {', '.join(allowed_statuses)}"
            )

        service_client = get_service_supabase()

        # Confirm this case is actively assigned to this officer
        assignment_response = (
            service_client.table("case_assignments")
            .select("assignment_id")
            .eq("case_id", case_id)
            .eq("officer_id", user_id)
            .eq("is_active", True)
            .limit(1)
            .execute()
        )

        assignments = assignment_response.data or []

        if not assignments:
            raise HTTPException(
                status_code=403,
                detail="You are not assigned to this case."
            )

        # Update only the case status.
        # Investigation notes are returned to the frontend for now;
        # persistent notes need a database column/table.
        response = (
            service_client.table("cases")
            .update({"status": progress.status})
            .eq("case_id", case_id)
            .execute()
        )

        if not response.data:
            raise HTTPException(status_code=404, detail="Case not found.")

        return {
            "message": "Investigation progress updated successfully.",
            "data": response.data
        }

    except HTTPException:
        raise
    except Exception as e:
        print("CASE PROGRESS UPDATE ERROR:", repr(e))
        raise HTTPException(
            status_code=500,
            detail=f"Could not update case progress: {str(e)}"
        )

# --------------------------------------------------
# UPDATE STATUS OF A CASE ASSIGNED TO THE POLICE OFFICER
# Frontend endpoint: PATCH /cases/{case_id}/status
# --------------------------------------------------

class CaseStatusUpdate(BaseModel):
    status: str


@router.patch("/{case_id}/status")
def update_assigned_case_status(
    case_id: int,
    update: CaseStatusUpdate,
    auth=Depends(get_authenticated_client)
):
    client, user_id = auth

    try:
        # Verify that the logged-in user is an approved, active police officer.
        profile_response = (
            client.table("profiles")
            .select("role, approval_status, is_active")
            .eq("id", user_id)
            .maybe_single()
            .execute()
        )
        profile = profile_response.data if profile_response else None

        if (
            not profile
            or profile.get("role") != "police_officer"
            or profile.get("approval_status") != "approved"
            or profile.get("is_active") is not True
        ):
            raise HTTPException(
                status_code=403,
                detail="Only approved and active police officers can update assigned case status."
            )

        # These are the database values sent by the React frontend.
        allowed_statuses = {
            "registered",
            "under_investigation",
            "closed"
        }
        if update.status not in allowed_statuses:
            raise HTTPException(
                status_code=400,
                detail="Invalid status. Allowed values: registered, under_investigation, closed."
            )

        service_client = get_service_supabase()
        if service_client is None:
            raise HTTPException(
                status_code=500,
                detail="Service database client is unavailable."
            )

        # Confirm that this case is actively assigned to the logged-in officer.
        assignment_response = (
            service_client.table("case_assignments")
            .select("assignment_id")
            .eq("case_id", case_id)
            .eq("officer_id", user_id)
            .eq("is_active", True)
            .limit(1)
            .execute()
        )
        assignments = assignment_response.data or []

        if not assignments:
            raise HTTPException(
                status_code=403,
                detail="This case is not actively assigned to you."
            )

        # Update the case status using the service-role client.
        response = (
            service_client.table("cases")
            .update({"status": update.status})
            .eq("case_id", case_id)
            .execute()
        )

        if not response.data:
            raise HTTPException(status_code=404, detail="Case not found.")

        return {
            "message": "Case status updated successfully.",
            "case_id": case_id,
            "status": update.status,
            "data": response.data
        }

    except HTTPException:
        raise
    except Exception as e:
        import traceback
        print("ASSIGNED CASE STATUS UPDATE ERROR:", repr(e))
        traceback.print_exc()
        raise HTTPException(
            status_code=500,
            detail=f"Could not update case status: {str(e)}"
        )



# --------------------------------------------------
# INVESTIGATION NOTES
# --------------------------------------------------

class InvestigationNoteCreate(BaseModel):
    notes: str


def _get_approved_profile(client, user_id):
    response = (
        client.table("profiles")
        .select("id, role, department_id, approval_status, is_active")
        .eq("id", user_id)
        .limit(1)
        .execute()
    )
    rows = response.data or []
    profile = rows[0] if rows else None
    if not profile or profile.get("approval_status") != "approved" or profile.get("is_active") is not True:
        raise HTTPException(status_code=403, detail="Your account is not approved or active.")
    return profile


def _ensure_case_notes_access(service_client, case_id, user_id, profile):
    case_response = (
        service_client.table("cases")
        .select("case_id, department_id")
        .eq("case_id", case_id)
        .limit(1)
        .execute()
    )
    cases = case_response.data or []
    if not cases:
        raise HTTPException(status_code=404, detail="Case not found.")
    case = cases[0]

    role = profile.get("role")
    if role == "admin":
        return
    if role == "senior_officer":
        if profile.get("department_id") != case.get("department_id"):
            raise HTTPException(status_code=403, detail="You cannot view notes outside your department.")
        return
    if role == "police_officer":
        assignment_response = (
            service_client.table("case_assignments")
            .select("assignment_id")
            .eq("case_id", case_id)
            .eq("officer_id", user_id)
            .eq("is_active", True)
            .limit(1)
            .execute()
        )
        if not (assignment_response.data or []):
            raise HTTPException(status_code=403, detail="This case is not assigned to you.")
        return
    raise HTTPException(status_code=403, detail="You are not authorized to access investigation notes.")


@router.get("/{case_id}/notes")
def get_investigation_notes(case_id: int, auth=Depends(get_authenticated_client)):
    client, user_id = auth
    try:
        profile = _get_approved_profile(client, user_id)
        service_client = get_service_supabase()
        if service_client is None:
            raise HTTPException(status_code=500, detail="Service database client is unavailable.")
        _ensure_case_notes_access(service_client, case_id, user_id, profile)
        response = (
            service_client.table("case_investigation_updates")
            .select("update_id, case_id, officer_id, notes, created_at, profiles:officer_id (full_name, email)")
            .eq("case_id", case_id)
            .order("created_at", desc=True)
            .execute()
        )
        return response.data or []
    except HTTPException:
        raise
    except Exception as e:
        import traceback
        print("GET INVESTIGATION NOTES ERROR:", repr(e))
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Could not load investigation notes: {str(e)}")


@router.post("/{case_id}/notes")
def add_investigation_note(case_id: int, note: InvestigationNoteCreate, auth=Depends(get_authenticated_client)):
    client, user_id = auth
    try:
        profile = _get_approved_profile(client, user_id)
        if profile.get("role") != "police_officer":
            raise HTTPException(status_code=403, detail="Only police officers can add investigation notes.")
        cleaned_notes = note.notes.strip()
        if not cleaned_notes:
            raise HTTPException(status_code=400, detail="Investigation note cannot be empty.")
        if len(cleaned_notes) > 5000:
            raise HTTPException(status_code=400, detail="Investigation note cannot exceed 5000 characters.")

        service_client = get_service_supabase()
        if service_client is None:
            raise HTTPException(status_code=500, detail="Service database client is unavailable.")
        _ensure_case_notes_access(service_client, case_id, user_id, profile)
        response = (
            service_client.table("case_investigation_updates")
            .insert({"case_id": case_id, "officer_id": user_id, "notes": cleaned_notes})
            .execute()
        )
        if not response.data:
            raise HTTPException(status_code=500, detail="Investigation note could not be saved.")
        return {"message": "Investigation note saved successfully.", "data": response.data}
    except HTTPException:
        raise
    except Exception as e:
        import traceback
        print("ADD INVESTIGATION NOTE ERROR:", repr(e))
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Could not save investigation note: {str(e)}")

# --------------------------------------------------
# GEMINI AI CRIME CLASSIFICATION
# --------------------------------------------------

class CrimeClassificationRequest(BaseModel):
    description: str


@router.post("/ai/classify")
def classify_crime_with_ai(
    request: CrimeClassificationRequest,
    auth=Depends(get_authenticated_client)
):
    """Return a local ML category candidate; never changes a case or legal status."""
    client, user_id = auth
    _get_approved_profile(client, user_id)

    description = (request.description or "").strip()
    if len(description) < 20:
        raise HTTPException(status_code=400, detail="Please provide at least 20 characters of incident details.")
    if len(description) > 5000:
        raise HTTPException(status_code=400, detail="Incident description must be 5,000 characters or fewer.")

    try:
        from app.ml_classifier import predict_incident
        return predict_incident(description)
    except FileNotFoundError as exc:
        print("CRIMETRACK ML MODEL ERROR:", str(exc))
        raise HTTPException(status_code=503, detail="Local crime classification model is missing. Restore the model file and restart FastAPI.")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        print("CRIMETRACK ML CLASSIFICATION ERROR:", repr(exc))
        raise HTTPException(status_code=503, detail="Local ML classification is unavailable. Check the backend ML dependencies and model compatibility.")


# --------------------------------------------------
# PERSONS MANAGEMENT
# --------------------------------------------------

class PersonCreate(BaseModel):
    case_id: int
    name: str
    age: Optional[int] = None
    gender: Optional[str] = None
    phone: Optional[str] = None
    role: str
    address: Optional[str] = None

class PersonUpdate(BaseModel):
    case_id: Optional[int] = None
    name: Optional[str] = None
    age: Optional[int] = None
    gender: Optional[str] = None
    phone: Optional[str] = None
    role: Optional[str] = None
    address: Optional[str] = None

def _person_case_access(service_client, case_id, user_id, profile, manage=False):
    rows = (service_client.table("cases").select("case_id, department_id")
            .eq("case_id", case_id).limit(1).execute().data or [])
    if not rows:
        raise HTTPException(status_code=404, detail="Linked crime case not found.")
    case = rows[0]
    role = profile.get("role")
    if role == "admin":
        return case
    if role == "senior_officer":
        if profile.get("department_id") != case.get("department_id"):
            raise HTTPException(status_code=403, detail="You cannot access persons outside your department.")
        return case
    if role == "police_officer" and not manage:
        assigned = (service_client.table("case_assignments").select("assignment_id")
                    .eq("case_id", case_id).eq("officer_id", user_id)
                    .eq("is_active", True).limit(1).execute().data or [])
        if not assigned:
            raise HTTPException(status_code=403, detail="This case is not assigned to you.")
        return case
    raise HTTPException(status_code=403, detail="You are not authorized to manage person records.")

@router.get("/persons")
def list_persons(auth=Depends(get_authenticated_client)):
    client, user_id = auth
    profile = _get_approved_profile(client, user_id)
    service = get_service_supabase()
    if service is None:
        raise HTTPException(status_code=500, detail="Service database client is unavailable.")
    query = service.table("persons").select("*").eq("is_archived", False).order("created_at", desc=True)
    rows = query.execute().data or []
    visible = []
    for person in rows:
        try:
            _person_case_access(service, person["case_id"], user_id, profile, manage=False)
            visible.append(person)
        except HTTPException as exc:
            if exc.status_code not in (403, 404):
                raise
    return visible

@router.post("/persons")
def create_person(person: PersonCreate, auth=Depends(get_authenticated_client)):
    client, user_id = auth
    profile = _get_approved_profile(client, user_id)
    if profile.get("role") not in ("admin", "senior_officer"):
        raise HTTPException(status_code=403, detail="Only Admin and Senior Officer can add persons.")
    service = get_service_supabase()
    if service is None:
        raise HTTPException(status_code=500, detail="Service database client is unavailable.")
    case = _person_case_access(service, person.case_id, user_id, profile, manage=True)
    payload = person.dict()
    payload.update({"department_id": case.get("department_id"), "created_by": user_id, "updated_by": user_id, "is_archived": False})
    payload["name"] = payload["name"].strip()
    if not payload["name"] or not payload["role"].strip():
        raise HTTPException(status_code=400, detail="Name and role are required.")
    result = service.table("persons").insert(payload).execute()
    if not result.data:
        raise HTTPException(status_code=500, detail="Person could not be saved.")
    return result.data[0]

@router.put("/persons/{person_id}")
def update_person(person_id: int, person: PersonUpdate, auth=Depends(get_authenticated_client)):
    client, user_id = auth
    profile = _get_approved_profile(client, user_id)
    if profile.get("role") not in ("admin", "senior_officer"):
        raise HTTPException(status_code=403, detail="Only Admin and Senior Officer can edit persons.")
    service = get_service_supabase()
    existing = service.table("persons").select("*").eq("person_id", person_id).eq("is_archived", False).limit(1).execute().data or []
    if not existing:
        raise HTTPException(status_code=404, detail="Person not found.")
    target_case_id = person.case_id if person.case_id is not None else existing[0]["case_id"]
    case = _person_case_access(service, target_case_id, user_id, profile, manage=True)
    payload = {k:v for k,v in person.dict(exclude_unset=True).items() if v is not None}
    if "name" in payload: payload["name"] = payload["name"].strip()
    payload.update({"case_id": target_case_id, "department_id": case.get("department_id"), "updated_by": user_id})
    result = service.table("persons").update(payload).eq("person_id", person_id).execute()
    return result.data[0] if result.data else {"message":"Person updated."}

@router.delete("/persons/{person_id}")
def archive_person(person_id: int, auth=Depends(get_authenticated_client)):
    client, user_id = auth
    profile = _get_approved_profile(client, user_id)
    if profile.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Only Admin can archive person records.")
    service = get_service_supabase()
    result = service.table("persons").update({"is_archived": True, "updated_by": user_id}).eq("person_id", person_id).eq("is_archived", False).execute()
    if not result.data:
        raise HTTPException(status_code=404, detail="Person not found.")
    return {"message":"Person archived successfully."}

# --------------------------------------------------
# SAVED AI CLASSIFICATIONS + OFFICER REVIEW HISTORY
# --------------------------------------------------

class CaseClassificationCreate(BaseModel):
    case_id: int
    description: str
    category: str
    severity: str
    priority: str
    reasoning: str
    indicators: List[str] = []
    information_needed: List[str] = []


class CaseClassificationReview(BaseModel):
    review_status: str
    final_category: Optional[str] = None
    final_severity: Optional[str] = None
    final_priority: Optional[str] = None
    review_notes: Optional[str] = None


def _classification_case_access(service_client, case_id, user_id, profile):
    rows = (
        service_client.table("cases")
        .select("case_id, department_id, case_number, title")
        .eq("case_id", case_id)
        .limit(1)
        .execute().data or []
    )
    if not rows:
        raise HTTPException(status_code=404, detail="Crime case not found.")
    case = rows[0]
    role = profile.get("role")
    if role == "admin":
        return case
    if role == "senior_officer":
        if str(profile.get("department_id")) != str(case.get("department_id")):
            raise HTTPException(status_code=403, detail="You cannot access classifications outside your department.")
        return case
    if role == "police_officer":
        assigned = (
            service_client.table("case_assignments")
            .select("assignment_id")
            .eq("case_id", case_id)
            .eq("officer_id", user_id)
            .eq("is_active", True)
            .limit(1)
            .execute().data or []
        )
        if not assigned:
            raise HTTPException(status_code=403, detail="This case is not assigned to you.")
        return case
    raise HTTPException(status_code=403, detail="You are not authorized to access this classification.")


@router.post("/classifications")
def save_case_classification(
    request: CaseClassificationCreate,
    auth=Depends(get_authenticated_client)
):
    """Save an AI suggestion as a pending-review case record; it is not an official determination."""
    client, user_id = auth
    profile = _get_approved_profile(client, user_id)
    if profile.get("role") not in ("admin", "senior_officer"):
        raise HTTPException(status_code=403, detail="Only Admin and Senior Officer can attach AI classifications to cases.")

    description = (request.description or "").strip()
    category = (request.category or "").strip()
    reasoning = (request.reasoning or "").strip()
    allowed_severity = {"Low", "Medium", "High", "Critical"}
    allowed_priority = {"Low", "Normal", "High", "Urgent"}
    if len(description) < 20 or len(description) > 5000:
        raise HTTPException(status_code=400, detail="Incident description must contain 20 to 5,000 characters.")
    if not category or len(category) > 100 or not reasoning:
        raise HTTPException(status_code=400, detail="A valid AI category and reasoning are required.")
    if request.severity not in allowed_severity or request.priority not in allowed_priority:
        raise HTTPException(status_code=400, detail="Invalid AI severity or priority value.")

    service = get_service_supabase()
    if service is None:
        raise HTTPException(status_code=500, detail="Service database client is unavailable.")
    case = _classification_case_access(service, request.case_id, user_id, profile)
    payload = {
        "case_id": request.case_id,
        "department_id": case.get("department_id"),
        "source_description": description,
        "ai_category": category,
        "ai_severity": request.severity,
        "ai_priority": request.priority,
        "ai_reasoning": reasoning[:1500],
        "ai_indicators": [str(item)[:250] for item in (request.indicators or [])[:4]],
        "ai_information_needed": [str(item)[:250] for item in (request.information_needed or [])[:4]],
        "model_name": "crimetrack-hybrid-ml-v3",
        "requested_by": user_id,
        "review_status": "pending_review"
    }
    try:
        result = service.table("crime_case_classifications").insert(payload).execute()
        if not result.data:
            raise HTTPException(status_code=500, detail="Classification could not be saved.")
        saved = result.data[0]
        service.table("crime_case_classification_reviews").insert({
            "classification_id": saved["classification_id"],
            "event_type": "submitted",
            "new_review_status": "pending_review",
            "notes": "AI classification submitted for authorized officer review.",
            "reviewed_by": user_id
        }).execute()
        saved["case_number"] = case.get("case_number")
        saved["case_title"] = case.get("title")
        return saved
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Could not save classification: {str(e)}")


@router.get("/classifications")
def list_case_classifications(
    case_id: Optional[int] = None,
    auth=Depends(get_authenticated_client)
):
    client, user_id = auth
    profile = _get_approved_profile(client, user_id)
    service = get_service_supabase()
    if service is None:
        raise HTTPException(status_code=500, detail="Service database client is unavailable.")
    query = service.table("crime_case_classifications").select("*").order("created_at", desc=True)
    if case_id is not None:
        query = query.eq("case_id", case_id)
    rows = query.execute().data or []
    visible = []
    for row in rows:
        try:
            case = _classification_case_access(service, row["case_id"], user_id, profile)
            row["case_number"] = case.get("case_number")
            row["case_title"] = case.get("title")
            visible.append(row)
        except HTTPException as exc:
            if exc.status_code not in (403, 404):
                raise
    return visible


@router.patch("/classifications/{classification_id}/review")
def review_case_classification(
    classification_id: int,
    request: CaseClassificationReview,
    auth=Depends(get_authenticated_client)
):
    client, user_id = auth
    profile = _get_approved_profile(client, user_id)
    if profile.get("role") not in ("admin", "senior_officer"):
        raise HTTPException(status_code=403, detail="Only Admin and Senior Officer can review AI classifications.")
    if request.review_status not in {"approved", "corrected", "rejected"}:
        raise HTTPException(status_code=400, detail="Review status must be approved, corrected, or rejected.")

    service = get_service_supabase()
    if service is None:
        raise HTTPException(status_code=500, detail="Service database client is unavailable.")
    existing_rows = (
        service.table("crime_case_classifications").select("*")
        .eq("classification_id", classification_id).limit(1).execute().data or []
    )
    if not existing_rows:
        raise HTTPException(status_code=404, detail="Saved classification not found.")
    existing = existing_rows[0]
    _classification_case_access(service, existing["case_id"], user_id, profile)

    final_category = request.final_category
    final_severity = request.final_severity
    final_priority = request.final_priority
    if request.review_status == "approved":
        final_category = (final_category or existing.get("ai_category") or "").strip()
        final_severity = final_severity or existing.get("ai_severity")
        final_priority = final_priority or existing.get("ai_priority")
    elif request.review_status == "corrected":
        final_category = (final_category or "").strip()
        if not final_category or final_severity not in {"Low", "Medium", "High", "Critical"} or final_priority not in {"Low", "Normal", "High", "Urgent"}:
            raise HTTPException(status_code=400, detail="For a correction, provide category, valid severity, and valid priority.")
    else:
        final_category = None
        final_severity = None
        final_priority = None

    notes = (request.review_notes or "").strip()
    update_payload = {
        "review_status": request.review_status,
        "final_category": final_category,
        "final_severity": final_severity,
        "final_priority": final_priority,
        "review_notes": notes or None,
        "reviewed_by": user_id,
        "reviewed_at": datetime.utcnow().isoformat()
    }
    try:
        updated_rows = (
            service.table("crime_case_classifications").update(update_payload)
            .eq("classification_id", classification_id).execute().data or []
        )
        service.table("crime_case_classification_reviews").insert({
            "classification_id": classification_id,
            "event_type": request.review_status,
            "previous_review_status": existing.get("review_status"),
            "new_review_status": request.review_status,
            "final_category": final_category,
            "final_severity": final_severity,
            "final_priority": final_priority,
            "notes": notes or None,
            "reviewed_by": user_id
        }).execute()
        return updated_rows[0] if updated_rows else {"message": "Classification review saved."}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Could not save classification review: {str(e)}")


@router.get("/classifications/{classification_id}/history")
def get_case_classification_history(
    classification_id: int,
    auth=Depends(get_authenticated_client)
):
    client, user_id = auth
    profile = _get_approved_profile(client, user_id)
    service = get_service_supabase()
    if service is None:
        raise HTTPException(status_code=500, detail="Service database client is unavailable.")
    rows = (
        service.table("crime_case_classifications").select("classification_id, case_id")
        .eq("classification_id", classification_id).limit(1).execute().data or []
    )
    if not rows:
        raise HTTPException(status_code=404, detail="Saved classification not found.")
    _classification_case_access(service, rows[0]["case_id"], user_id, profile)
    return (
        service.table("crime_case_classification_reviews").select("*")
        .eq("classification_id", classification_id).order("created_at", desc=True)
        .execute().data or []
    )


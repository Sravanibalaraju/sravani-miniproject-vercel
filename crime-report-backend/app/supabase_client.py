
import os
from pathlib import Path
from dotenv import load_dotenv
from supabase import create_client, Client

# Explicitly locate the .env file in the backend root folder
ENV_FILE = Path(__file__).resolve().parent.parent / ".env"

load_dotenv(dotenv_path=ENV_FILE, override=True)

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_KEY")
SUPABASE_SERVICE_ROLE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY")


def get_user_supabase(access_token: str) -> Client:
    if not SUPABASE_URL or not SUPABASE_KEY:
        raise ValueError("Supabase URL or publishable key is missing.")

    client = create_client(SUPABASE_URL, SUPABASE_KEY)

    user_response = client.auth.get_user(access_token)

    if not user_response or not user_response.user:
        raise ValueError("Invalid authentication token.")

    client.postgrest.auth(access_token)
    return client


def get_service_supabase() -> Client:
    print("ENV FILE:", ENV_FILE)
    print("ENV FILE EXISTS:", ENV_FILE.exists())
    print(
        "SERVICE ROLE KEY LOADED:",
        bool(SUPABASE_SERVICE_ROLE_KEY)
    )

    if not SUPABASE_URL or not SUPABASE_SERVICE_ROLE_KEY:
        raise ValueError(
            "Supabase URL or SUPABASE_SERVICE_ROLE_KEY is missing. "
            f"Check backend .env at: {ENV_FILE}"
        )

    return create_client(
        SUPABASE_URL,
        SUPABASE_SERVICE_ROLE_KEY
    )

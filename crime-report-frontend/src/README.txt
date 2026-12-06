CrimeTrack Supabase Auth + Admin Approval update

Replace your existing src/App.jsx and src/App.css with the files in this package.
Keep your existing src/supabaseClient.js unchanged.

Requirements:
- @supabase/supabase-js installed
- Existing VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env
- profiles.id must reference auth.users.id
- profiles must contain full_name, email, role, is_active, approval_status
- Supabase email confirmation should be disabled for this current registration flow, so signUp returns an active session and the profile insert can run.
- The admin profile must already exist, with role='admin', is_active=true, approval_status='approved'.
- The RLS policies previously added for profile SELECT/INSERT/UPDATE must be active.

After replacing files: restart Vite with npm run dev.
Admin: open Settings to see Pending Registrations; use Approve or Reject.
New registrations are always police_officer + pending + inactive.

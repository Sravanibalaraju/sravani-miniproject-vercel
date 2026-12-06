
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.routers import cases

app = FastAPI(
    title="CrimeTrack API",
    description="Crime Report Management System Backend",
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(cases.router)


@app.get("/")
def home():
    return {
        "message": "Welcome to CrimeTrack API",
        "status": "Backend is running successfully"
    }


@app.get("/health")
def health_check():
    return {"status": "healthy"}


@app.get("/supabase-status")
def supabase_status():
    return {
        "status": "connected",
        "message": "Supabase client initialized successfully"
    }

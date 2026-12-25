from fastapi import FastAPI
from database import Base, engine




from auth import router as auth_router
from candidate_profile import router as profile_router
from resume import router as resume_router
from skill_gap import router as skill_gap_router

Base.metadata.create_all(bind=engine)

app = FastAPI()




from fastapi.middleware.cors import CORSMiddleware

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173" , "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(profile_router)
app.include_router(resume_router)
app.include_router(skill_gap_router)

@app.get("/")
def home():
    return {"message": "Resume Builder API is running"}

@app.get("/test-db")
def test_db():
    try:
        with engine.connect() as connection:
            return {"database": "Connected successfully!"}
    except Exception as e:
        return {"error": str(e)}
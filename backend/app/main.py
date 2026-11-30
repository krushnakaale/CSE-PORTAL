from contextlib import asynccontextmanager
from fastapi import FastAPI
from app.api.v1.router import api_router
from app.database.mongo import init_db
from app.middleware.security import register_middleware
from app.frontend import register_frontend_routes


@asynccontextmanager
async def lifespan(_: FastAPI):
    try:
        init_db()
    except Exception:
        # Allow app boot for /api/health error reporting even if DB starts later
        pass
    yield


def create_app() -> FastAPI:
    application = FastAPI(
        title='CSE-PORTAL API',
        description='Modular FastAPI + MongoDB API for CSE Department Portal',
        version='2.0.0',
        lifespan=lifespan,
    )
    register_middleware(application)
    # Primary v1 API routes
    application.include_router(api_router, prefix='/api/v1')
    # Backward compatibility alias for existing /api/* clients
    application.include_router(api_router, prefix='/api')
    # Serve the built React app from the same host as the API when available.
    register_frontend_routes(application)
    return application


app = create_app()

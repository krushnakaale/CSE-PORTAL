# from contextlib import asynccontextmanager
# from fastapi import FastAPI
# from app.api.v1.router import api_router
# from app.database.mongo import init_db
# from app.middleware.security import register_middleware
# from app.frontend import register_frontend_routes


# @asynccontextmanager
# async def lifespan(_: FastAPI):
#     try:
#         init_db()
#     except Exception:
#         # Allow app boot for /api/health error reporting even if DB starts later
#         pass
#     yield


# def create_app() -> FastAPI:
#     application = FastAPI(
#         title='CSE-PORTAL API',
#         description='Modular FastAPI + MongoDB API for CSE Department Portal',
#         version='2.0.0',
#         lifespan=lifespan,
#     )
#     register_middleware(application)
#     # Primary v1 API routes
#     application.include_router(api_router, prefix='/api/v1')
#     # Backward compatibility alias for existing /api/* clients
#     application.include_router(api_router, prefix='/api')
#     # Serve the built React app from the same host as the API when available.
#     register_frontend_routes(application)
#     return application


# app = create_app()



import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from app.api.v1.router import api_router
from app.database.mongo import init_db
from app.middleware.security import register_middleware
from app.frontend import register_frontend_routes
from app.core.config import ROOT_DIR


logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_: FastAPI):
    try:
        init_db()
        logger.info("MongoDB initialization successful.")
    except Exception as exc:
        logger.error(
            "MongoDB initialization failed: %s",
            type(exc).__name__
        )

    yield


def create_app() -> FastAPI:
    application = FastAPI(
        title="CSE-PORTAL API",
        description="Modular FastAPI + MongoDB API for CSE Department Portal",
        version="2.0.0",
        lifespan=lifespan,
    )

    # Security middleware
    register_middleware(application)

    # Primary API routes
    application.include_router(
        api_router,
        prefix="/api/v1"
    )

    # Backward compatibility
    application.include_router(
        api_router,
        prefix="/api"
    )

    # Root endpoint for standalone backend deployment
    frontend_index = ROOT_DIR / "frontend" / "dist" / "index.html"

    if not frontend_index.is_file():

        @application.api_route(
            "/",
            methods=["GET", "HEAD"],
            include_in_schema=False,
        )
        async def root():
            return {
                "status": "ok",
                "service": "CSE-PORTAL API",
                "version": "2.0.0",
                "docs": "/docs",
                "health": "/api/v1/health",
            }

    # Serve React frontend when a production build exists
    register_frontend_routes(application)

    return application


app = create_app()

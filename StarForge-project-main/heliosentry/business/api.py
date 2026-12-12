"""Browser-scoped profile operations for the existing, account-free API."""
import hashlib
import re
import secrets
import sqlite3
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute

from pydantic import StrictBool

from . import assessment, demos, reports, storage
from .evidence import ForecastError
from .profiles import Fields, Profile, Update

PREFIX = "/api/business/v1/organizations"
COOKIE = "heliosentry_profiles"
PRIVATE = {"Cache-Control": "private, no-store", "Vary": "Cookie, Origin"}


def _validation_message(exc):
    # FastAPI's default validation detail may echo the entire submitted profile.
    issue = exc.errors()[0]
    path = issue.get("loc", ())
    if "path" in path:
        return "Check the organization, assessment and report identifiers."
    if "assessment_saved" in path or "relevant_findings" in path or "read" in path:
        return "Use true or false for alert settings."
    if "query" in path:
        return "Check the requested page size and offset."
    if "latitude" in path or "longitude" in path or "locations" in path:
        return "Check location names and coordinate pairs. Latitude must be within ±90 and longitude within ±180."
    if "display_name" in path:
        return "Enter an organization name of 1 to 120 characters."
    if "assets" in path:
        return "Check asset names, identifiers and industry details."
    if "revision" in path:
        return "A valid profile revision is required."
    return "Check the industry, field lengths and profile details."


class PrivateRoute(APIRoute):
    def get_route_handler(self):
        handler = super().get_route_handler()

        async def private(request: Request):
            def error(status, message):
                return JSONResponse({"detail": message}, status_code=status, headers=PRIVATE)

            url = request.url
            origin = request.headers.get("origin")
            if url.scheme != "https" and url.hostname not in {"localhost", "127.0.0.1", "::1"}:
                return error(403, "Open HelioSentry over HTTPS or on localhost to use profiles.")
            if (origin and origin != f"{url.scheme}://{url.netloc}") or (
                request.headers.get("sec-fetch-site") not in {None, "same-origin", "none"}
            ):
                return error(403, "Open profiles from HelioSentry.")
            if request.method in {"POST", "PUT"}:
                if request.headers.get("content-type", "").split(";")[0].strip().lower() != "application/json":
                    return error(415, "Send the request as JSON.")
            try:
                response = await handler(request)
            except RequestValidationError as exc:
                if "/reports" in url.path and "body" in exc.errors()[0].get("loc", ()):
                    return error(422, "Send an empty JSON object. Reports use the saved assessment.")
                if "/assessments" in url.path and "body" in exc.errors()[0].get("loc", ()):
                    return error(422, "Send an empty JSON object. Assessment inputs come from the server.")
                return error(422, _validation_message(exc))
            except ForecastError as exc:
                return error(503, {"code": exc.code, "message": str(exc)})
            except storage.InvalidProfile:
                return error(422, {"code": "invalid_profile", "message": "Check the saved profile and geographic inputs."})
            except storage.MissingReport:
                return error(404, "Report not found in this browser.")
            except storage.MissingAssessment:
                return error(404, "Assessment not found in this browser.")
            except storage.MissingOrganization:
                return error(404, "Organization not found in this browser.")
            except storage.Conflict as exc:
                return error(409, str(exc))
            except (sqlite3.Error, OSError, ValueError):
                if "/alerts" in url.path:
                    return error(503, "Unable to access the alert center. Refresh to check saved changes.")
                if "/demos/" in url.path:
                    return error(503, "The demonstration is unavailable.")
                if "/reports" in url.path:
                    return error(503, {"code": "report_unavailable", "message": "Unable to save or read the report."})
                if "/assessments" in url.path:
                    return error(503, {"code": "assessment_unavailable", "message": "Unable to save or read the assessment."})
                return error(503, "Profile storage is unavailable. Please try again.")
            except HTTPException as exc:
                return error(exc.status_code, exc.detail)
            response.headers.update(PRIVATE)
            return response

        return private


router = APIRouter(prefix=PREFIX, route_class=PrivateRoute, tags=["Organization profiles"])


def _owner(request: Request, response: Response):
    # No user accounts exist. Issue a random browser capability only on the
    # collection read. Require its round trip before persisting any profile.
    token = request.cookies.get(COOKIE, "")
    if not re.fullmatch(r"[A-Za-z0-9_-]{43}", token):
        if request.method != "GET" or request.path_params:
            raise HTTPException(403, "Open Organizations and enable cookies in this browser first.")
        token = secrets.token_urlsafe(32)
        response.set_cookie(COOKIE, token, path=PREFIX, httponly=True, samesite="strict",
                            secure=request.url.scheme == "https", max_age=365 * 86400)
    return hashlib.sha256(token.encode("ascii")).hexdigest()


@router.get("")
def list_organizations(owner: str = Depends(_owner)):
    return {"organizations": storage.summaries(owner)}


@router.post("", status_code=201)
def create_organization(profile: Profile, owner: str = Depends(_owner)):
    return storage.save(owner, profile)


@router.get("/{organization_id}")
def get_organization(organization_id: UUID, owner: str = Depends(_owner)):
    return storage.get(owner, str(organization_id))


@router.put("/{organization_id}")
def update_organization(organization_id: UUID, update: Update, owner: str = Depends(_owner)):
    return storage.save(owner, update.profile, str(organization_id), update.revision)


class AssessmentRequest(Fields):
    """No caller-supplied predictions, ownership, or science overrides."""


@router.post("/{organization_id}/assessments", status_code=201)
def generate_assessment(organization_id: UUID, request: Request, body: AssessmentRequest,
                        owner: str = Depends(_owner)) -> assessment.Assessment:
    return assessment.generate(owner, str(organization_id), getattr(request.app.state, "forecast_provider", None))


@router.get("/{organization_id}/assessments/latest")
def latest_assessment(organization_id: UUID, owner: str = Depends(_owner)) -> assessment.Assessment:
    return assessment.retrieve(owner, str(organization_id))


@router.get("/{organization_id}/assessments/{assessment_id}")
def get_assessment(organization_id: UUID, assessment_id: UUID,
                   owner: str = Depends(_owner)) -> assessment.Assessment:
    return assessment.retrieve(owner, str(organization_id), str(assessment_id))


REPORTS = "/{organization_id}/assessments/{assessment_id}/reports"


class ReportRequest(Fields):
    """Report generation only accepts an empty JSON object."""


@router.post(REPORTS)
def generate_report(organization_id: UUID, assessment_id: UUID, body: ReportRequest,
                    owner: str = Depends(_owner)) -> reports.Report:
    return reports.generate(owner, str(organization_id), str(assessment_id))


@router.post(REPORTS + "/regenerate", status_code=201)
def regenerate_report(organization_id: UUID, assessment_id: UUID, body: ReportRequest,
                      owner: str = Depends(_owner)) -> reports.Report:
    return reports.generate(owner, str(organization_id), str(assessment_id), regenerate=True)


@router.get(REPORTS + "/latest")
def latest_report(organization_id: UUID, assessment_id: UUID,
                  owner: str = Depends(_owner)) -> reports.Report:
    return reports.retrieve(owner, str(organization_id), str(assessment_id))


@router.get(REPORTS + "/status")
def report_status(organization_id: UUID, assessment_id: UUID,
                  owner: str = Depends(_owner)) -> reports.GenerationStatus:
    return reports.status(owner, str(organization_id), str(assessment_id))


@router.get(REPORTS + "/{report_id}")
def get_report(organization_id: UUID, assessment_id: UUID, report_id: UUID,
               owner: str = Depends(_owner)) -> reports.Report:
    return reports.retrieve(owner, str(organization_id), str(assessment_id), str(report_id))


@router.get("/demos/{industry}")
def demo_workspace(industry: Literal["telecommunications", "aviation", "satellite_operations",
                                     "power_infrastructure"], owner: str = Depends(_owner)):
    return demos.workspace(industry)


@router.get("/{organization_id}/assessments")
def assessment_history(organization_id: UUID, offset: int = Query(0, ge=0, le=2147483647),
                       limit: int = Query(12, ge=1, le=50), owner: str = Depends(_owner)):
    return assessment.history(owner, str(organization_id), offset, limit)


class Preferences(Fields):
    assessment_saved: StrictBool
    relevant_findings: StrictBool


class ReadState(Fields):
    read: StrictBool


@router.get("/{organization_id}/alerts")
def alerts(organization_id: UUID, offset: int = Query(0, ge=0, le=2147483647),
           limit: int = Query(12, ge=1, le=50), owner: str = Depends(_owner)):
    return storage.inbox(owner, str(organization_id), offset, limit)


@router.put("/{organization_id}/alerts/preferences")
def preferences(organization_id: UUID, settings: Preferences, owner: str = Depends(_owner)):
    return storage.set_preferences(owner, str(organization_id), settings)


@router.put("/{organization_id}/alerts/{assessment_id}")
def update_alert(organization_id: UUID, assessment_id: UUID, state: ReadState, owner: str = Depends(_owner)):
    return storage.set_read(owner, str(organization_id), str(assessment_id), state.read)

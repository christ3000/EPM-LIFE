import hmac
import os
from typing import Annotated

from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

MAX_INT = 1_000_000_000

app = FastAPI(
    title="EPM Reporting",
    version="1.0.0",
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
)


class SummaryInput(BaseModel):
    revenue: int = Field(ge=0, le=MAX_INT)
    expenses: int = Field(ge=0, le=MAX_INT)
    to_transfer: int = Field(ge=0, le=MAX_INT)
    attendance: int = Field(ge=0, le=MAX_INT)


def verify_service_token(authorization: Annotated[str | None, Header()] = None) -> None:
    expected = os.getenv("REPORTING_SERVICE_TOKEN", "")
    if not expected or not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Service token invalide.")
    supplied = authorization[len("Bearer "):]
    if not hmac.compare_digest(supplied, expected):
        raise HTTPException(status_code=401, detail="Service token invalide.")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/summary", dependencies=[Depends(verify_service_token)])
def summarize(data: SummaryInput) -> dict[str, int]:
    return {
        "revenue": data.revenue,
        "expenses": data.expenses,
        "net": data.revenue - data.expenses,
        "to_transfer": data.to_transfer,
        "attendance": data.attendance,
    }

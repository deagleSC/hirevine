"""Tracing and error tracking.

OpenTelemetry gives every request a trace ID (from the incoming `traceparent`, or a new one), which
logs, outgoing HTTP calls and events carry. Spans are exported over OTLP when an endpoint is set.
Sentry captures errors when SENTRY_DSN is set.
"""

from __future__ import annotations

import logging

from fastapi import FastAPI
from opentelemetry import propagate, trace
from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor
from opentelemetry.instrumentation.httpx import HTTPXClientInstrumentor
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor
from opentelemetry.sdk.trace.sampling import ParentBasedTraceIdRatio

from hirevine_core.config import ServiceSettings

log = logging.getLogger("hirevine.telemetry")
_configured = False


def setup_telemetry(app: FastAPI, settings: ServiceSettings) -> None:
    global _configured
    if not _configured:
        provider = TracerProvider(
            resource=Resource.create({"service.name": f"hirevine-{settings.service_name}",
                                      "deployment.environment": settings.app_env}),
            sampler=ParentBasedTraceIdRatio(settings.otel_sample_ratio),
        )
        if settings.otel_exporter_otlp_endpoint:
            from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter

            endpoint = settings.otel_exporter_otlp_endpoint.rstrip("/") + "/v1/traces"
            provider.add_span_processor(BatchSpanProcessor(OTLPSpanExporter(endpoint=endpoint)))
        trace.set_tracer_provider(provider)
        HTTPXClientInstrumentor().instrument()
        if settings.sentry_dsn:
            import sentry_sdk

            sentry_sdk.init(dsn=settings.sentry_dsn, environment=settings.app_env,
                            release=f"{settings.service_name}", send_default_pii=False, traces_sample_rate=0)
        _configured = True
    FastAPIInstrumentor.instrument_app(app, excluded_urls="healthz,readyz")


def current_trace_id() -> str | None:
    ctx = trace.get_current_span().get_span_context()
    return format(ctx.trace_id, "032x") if ctx.is_valid else None


def current_traceparent() -> str | None:
    carrier: dict[str, str] = {}
    propagate.inject(carrier)
    return carrier.get("traceparent")


def tracer(name: str = "hirevine") -> trace.Tracer:
    return trace.get_tracer(name)

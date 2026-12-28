import os

from openinference.instrumentation.openai_agents import OpenAIAgentsInstrumentor
from opentelemetry import trace as trace_api
from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor
from restate.ext.tracing import RestateTracerProvider

provider = TracerProvider(
    resource=Resource.create({"service.name": "restate-openai-agent"})
)
provider.add_span_processor(
    BatchSpanProcessor(
        OTLPSpanExporter(
            endpoint="https://otel.agnost.ai/v1/traces",
            headers={"X-Agnost-Project-ID": os.environ["AGNOST_PROJECT_ID"]},
        )
    )
)
trace_api.set_tracer_provider(provider)

OpenAIAgentsInstrumentor().instrument(
    tracer_provider=RestateTracerProvider(provider)
)

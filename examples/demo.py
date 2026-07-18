"""Generate a small local dataset that exercises AgentTrace's main views."""

from __future__ import annotations

import logging
from concurrent.futures import ThreadPoolExecutor

from agenttrace import trace
from agenttrace.context import copy_context_call

logging.basicConfig(level=logging.INFO)
trace.configure(project="agenttrace-demo")


@trace.task(name="Planner", node_key="demo.planner")
def plan(message: str, attempt: int) -> dict[str, object]:
    logging.getLogger("demo.planner").info("Planning attempt %s", attempt)
    return {"message": message, "attempt": attempt}


@trace.tool(name="Order search", node_key="demo.order-search")
def search_orders(customer_id: str) -> list[dict[str, str]]:
    return [{"order_id": "A-1042", "status": "shipped", "customer_id": customer_id}]


@trace.retriever(name="Policy lookup", node_key="demo.policy")
def retrieve_policy(query: str) -> str:
    return f"Policy excerpt for {query}"


@trace.llm(name="Answer model", node_key="demo.answer-model")
def answer(prompt: str) -> str:
    return f"Answer: {prompt}"


@trace.turn()
@trace.agent(name="Customer service", node_key="demo.agent")
def chat(message: str) -> str:
    plan(message, 1)
    with ThreadPoolExecutor(max_workers=2) as executor:
        orders = executor.submit(copy_context_call(search_orders, "customer-42"))
        policy = executor.submit(copy_context_call(retrieve_policy, message))
        context = [orders.result(), policy.result()]
    plan(message, 2)
    return answer(str(context))


if __name__ == "__main__":
    with trace.session("agenttrace-demo-session"):
        chat("Where is my order?")
        chat("What is the return policy?")
    print("Demo recorded. Run: agenttrace ui")

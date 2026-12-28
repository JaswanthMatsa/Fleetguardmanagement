"""
One small client for every free tier. Groq, Google AI Studio and OpenRouter all speak the OpenAI chat format, so only
the address, the key and the model name differ. Any failure moves on to the next provider, and then to the caller's
template. Keys come from the environment and never appear in logs or replies.
"""
import os
import time

import httpx

PROVIDERS = {  # name: (address, key variable, model variable, default model)
    "groq": ("https://api.groq.com/openai/v1", "GROQ_API_KEY", "GROQ_MODEL", "openai/gpt-oss-120b"),
    "gemini": ("https://generativelanguage.googleapis.com/v1beta/openai", "GEMINI_API_KEY", "GEMINI_MODEL", "gemini-flash-latest"),
    "openrouter": ("https://openrouter.ai/api/v1", "OPENROUTER_API_KEY", "OPENROUTER_MODEL", "openrouter/free"),
}


class LlmClient:
    def __init__(self, env=os.environ, transport=None, clock=time.monotonic):
        order = [p.strip().lower() for p in env.get("LLM_PROVIDERS", "groq,gemini,openrouter").split(",")]
        self.ready = [(p, PROVIDERS[p][0], env[PROVIDERS[p][1]].strip(), env.get(PROVIDERS[p][2]) or PROVIDERS[p][3])
                      for p in order if p in PROVIDERS and env.get(PROVIDERS[p][1], "").strip()]
        self.resting: dict[str, float] = {}  # provider: when it may be tried again
        self.clock = clock
        self.daily = int(env.get("LLM_DAILY_LIMIT") or 300)  # stay well inside the free quotas; 0 turns the models off
        self.used, self.day = 0, None
        self.http = httpx.Client(timeout=float(env.get("LLM_TIMEOUT_S", "20")), transport=transport)

    def status(self):
        now = self.clock()
        return [{"provider": p, "model": m, "available": self.resting.get(p, 0) <= now} for p, _, _, m in self.ready]

    def chat(self, messages: list[dict], max_tokens: int = 1400) -> tuple[dict | None, str | None]:
        """Returns ({text, provider, model}, None), or (None, reason) when no provider could answer."""
        if not self.ready:
            return None, "no API key set"
        today = int(self.clock() // 86_400)
        if today != self.day:
            self.used, self.day = 0, today
        if self.used >= self.daily:
            return None, "daily limit reached"
        self.used += 1
        reason = "all providers are resting after errors"
        for provider, base, key, model in self.ready:
            if self.resting.get(provider, 0) > self.clock():
                continue
            try:
                res = self.http.post(f"{base}/chat/completions", headers={"Authorization": f"Bearer {key}"},
                                     json={"model": model, "messages": messages, "temperature": 0.2, "max_tokens": max_tokens})
                if res.status_code == 200:
                    text = (res.json()["choices"][0]["message"].get("content") or "").strip()
                    if text:
                        return {"text": text, "provider": provider, "model": model}, None
                    reason = f"{provider}: empty reply"
                    continue
                limited = res.status_code == 429
                reason = f"{provider}: {'rate limit reached' if limited else f'HTTP {res.status_code}'}"
                try:
                    wait = float(res.headers.get("retry-after", 60 if limited else 30))
                except ValueError:
                    wait = 60
                self.resting[provider] = self.clock() + min(wait, 600)
            except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError) as e:
                reason = f"{provider}: {type(e).__name__}"
                self.resting[provider] = self.clock() + 30
        return None, reason

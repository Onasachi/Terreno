"use client";
import { CodeTabs } from "./Copy";
import { exampleModel, useCatalog } from "./api";

/** Live numbers under the hero buttons. Shows nothing it cannot back up. */
export function HeroFacts() {
  const { data } = useCatalog();
  return (
    <ul className="facts">
      <li><b>₦100</b> minimum top-up</li>
      {data && (
        <>
          <li><b>{data.models.length}</b> models</li>
          {data.rate && <li><b>₦{Number(data.rate.usd_ngn).toLocaleString("en-NG")}</b> per dollar today</li>}
        </>
      )}
    </ul>
  );
}

export function HeroCode() {
  const { data } = useCatalog();
  const model = data ? exampleModel(data.models) : "mistralai/Mistral-Nemo-Instruct-2407-TEE";
  const rate = data?.rate ? data.rate.usd_ngn : "…";
  const tabs = [
    {
      name: "Python",
      code: `from openai import OpenAI

client = OpenAI(
    base_url="https://terreno.world/v1",
    api_key="trn_...",
)

reply = client.chat.completions.create(
    model="${model}",
    messages=[{"role": "user", "content": "Ẹ káàárọ̀!"}],
)`,
    },
    {
      name: "JavaScript",
      code: `import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "https://terreno.world/v1",
  apiKey: "trn_...",
});

const reply = await client.chat.completions.create({
  model: "${model}",
  messages: [{ role: "user", content: "Ẹ káàárọ̀!" }],
});`,
    },
    {
      name: "curl",
      code: `curl https://terreno.world/v1/chat/completions \\
  -H "Authorization: Bearer trn_..." \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "${model}",
    "messages": [{"role": "user", "content": "Ẹ káàárọ̀!"}]
  }'`,
    },
  ];
  return (
    <div>
      <CodeTabs tabs={tabs} />
      <div className="code" style={{ marginTop: -14 }}>
        <div className="receipt" style={{ borderTop: 0, marginTop: 0 }} aria-label="Every response carries a naira receipt">
          <span>&quot;terreno&quot;:</span>
          <span>cost_ngn <b>&quot;0.01&quot;</b></span>
          <span>subnet <b>&quot;chutes&quot;</b></span>
          <span>usd_ngn <b>&quot;{rate}&quot;</b></span>
        </div>
      </div>
    </div>
  );
}

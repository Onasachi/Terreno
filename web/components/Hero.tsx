"use client";
import { CodeTabs } from "./Copy";
import { exampleModel, useCatalog } from "./api";

/** Live numbers under the hero buttons. Shows nothing it cannot back up. */
export function HeroFacts() {
  const { data } = useCatalog();
  return (
    <ul className="facts">
      <li><b>₦100</b> minimum top-up</li>
      <li><b>3</b> Bittensor subnets</li>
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
    <div className="stage">
      <CodeTabs tabs={tabs} />
      <div className="slip" role="img" aria-label="Every response carries a receipt in naira">
        <div className="t">Receipt <small>chat.completions</small></div>
        <dl>
          <dt>Subnet</dt><dd>Chutes · SN64</dd>
          <dt>Tokens</dt><dd>9 in / 40 out</dd>
          <dt>Rate</dt><dd>₦{rate === "…" ? "…" : Number(rate).toLocaleString("en-NG")} / $1</dd>
        </dl>
        <div className="total"><span>You paid</span><b>₦0.01</b></div>
      </div>
    </div>
  );
}

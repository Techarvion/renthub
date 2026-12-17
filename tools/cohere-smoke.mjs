// Minimal Cohere smoke test for the Rent Hub listing-moderation use case.
// Requires COHERE_API_KEY in the environment (trial key is fine for evaluation).
const key = process.env.COHERE_API_KEY;
if (!key) {
  console.error("Set COHERE_API_KEY to a Cohere trial or production key.");
  process.exit(1);
}

const listing = {
  title: "Sunny 2 bedroom apartment near Bondi Beach",
  suburb: "Bondi Beach",
  rent: "$980 per week",
  bedrooms: 2,
  bathrooms: 1,
  parking: "1 car space",
  description:
    "Bright two bedroom apartment, north facing balcony, internal laundry, walk to the beach and shops. Available 12 December.",
};

const prompt = `You are moderating a rental listing for Rent Hub, a Sydney rental marketplace.
Review this listing for missing facts, possible duplicate or scam signals, and compliance risks.
Return strict JSON with keys: decision ("approve"|"review"|"reject"), risks (array of short strings), missing (array of short strings), summary (one sentence).

Listing: ${JSON.stringify(listing)}`;

const res = await fetch("https://api.cohere.com/v2/chat", {
  method: "POST",
  headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
  body: JSON.stringify({
    model: "command-r7b-12-2024",
    messages: [{ role: "user", content: prompt }],
    temperature: 0.2,
  }),
});

if (!res.ok) {
  console.error("HTTP", res.status, await res.text());
  process.exit(1);
}

const data = await res.json();
const text = data.message?.content?.find((p) => p.type === "text")?.text ?? "";
console.log(JSON.stringify({ usage: data.usage, output: text }, null, 2));

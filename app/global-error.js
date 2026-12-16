"use client";

export default function GlobalError({ reset }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: "Inter, system-ui, sans-serif", background: "#F6F5F2", color: "#0B0B0C" }}>
        <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24 }}>
          <div style={{ maxWidth: 560, background: "#fff", border: "1px solid #E7E3DC", borderRadius: 24, padding: 40, textAlign: "center" }}>
            <p style={{ color: "#D6157F", fontSize: 12, fontWeight: 800, letterSpacing: ".14em", textTransform: "uppercase" }}>Rent Hub</p>
            <h1 style={{ fontSize: 34, lineHeight: 1.02, margin: "12px 0 0" }}>The app needs a refresh.</h1>
            <p style={{ color: "#42424A", lineHeight: 1.6, marginTop: 14 }}>Your data is safe. Reload to continue.</p>
            <button type="button" onClick={() => reset()} style={{ marginTop: 24, background: "#D6157F", color: "#fff", border: 0, borderRadius: 999, padding: "12px 22px", fontWeight: 700, cursor: "pointer" }}>Reload Rent Hub</button>
          </div>
        </main>
      </body>
    </html>
  );
}

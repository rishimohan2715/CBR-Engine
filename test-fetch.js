async function test() {
  const res = await fetch("http://localhost:11434/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: "llama3.1", messages: [{role: "user", content: "hi"}] })
  }).catch(e => ({ ok: false, status: e.message }));
  
  if (res.ok !== undefined && res.ok === false) {
    console.log("Fetch failed:", res.status);
    return;
  }
  
  console.log("Status:", res.status);
  const text = await res.text();
  console.log("Body:", text);
}
test();

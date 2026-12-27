import { serve } from "https://deno.land/std@0.168.0/http/server.ts"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders })
  }

  try {
    const { email } = await req.json()

    if (!email) {
      return new Response(
        JSON.stringify({ error: "Email is required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      )
    }

    const resendApiKey = Deno.env.get("RESEND_API_KEY")

    if (!resendApiKey) {
      // No API key configured — return success silently so signup doesn't break
      return new Response(
        JSON.stringify({ message: "Email service not configured, skipping" }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      )
    }

    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: "Momentum <onboarding@resend.dev>",
        to: email,
        subject: "Welcome to Momentum!",
        html: `
          <div style="font-family: 'Inter', Arial, sans-serif; background: #0a0a0a; color: #f5f5f5; padding: 40px; text-align: center;">
            <h1 style="color: #00ff88; font-size: 2.5rem; margin-bottom: 8px;">Welcome to Momentum!</h1>
            <p style="color: #888; font-size: 1.1rem; margin-bottom: 32px;">Build consistency, one day at a time.</p>
            <div style="background: #111; border: 1px solid #1e1e1e; border-radius: 12px; padding: 32px; max-width: 480px; margin: 0 auto; text-align: left;">
              <p style="color: #f5f5f5; line-height: 1.6;">Your account is all set up and ready to go. Here's how to get started:</p>
              <ol style="color: #aaa; line-height: 2; padding-left: 20px;">
                <li>Add 4-5 habits you want to track daily</li>
                <li>Check them off each day as you complete them</li>
                <li>Watch your streaks grow and view your analytics</li>
                <li>Stay consistent and build momentum!</li>
              </ol>
              <a href="${Deno.env.get("SUPABASE_URL") || "https://momentum.app"}" style="display: inline-block; margin-top: 24px; background: #00ff88; color: #000; padding: 14px 32px; border-radius: 8px; text-decoration: none; font-weight: 600;">Start Tracking</a>
            </div>
            <p style="color: #555; font-size: 0.85rem; margin-top: 32px;">© Momentum — Build better habits, every day.</p>
          </div>
        `,
      }),
    })

    if (!response.ok) {
      const errText = await response.text()
      return new Response(
        JSON.stringify({ error: `Email send failed: ${errText}` }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      )
    }

    return new Response(
      JSON.stringify({ message: "Welcome email sent" }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    )
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err.message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    )
  }
})

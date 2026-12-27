import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
}

function generateInsights(habits, logs) {
  const insights = []
  const today = new Date().toISOString().split("T")[0]

  // Overall completion rate
  const totalLogs = logs.length
  const completedLogs = logs.filter((l) => l.completed).length
  const overallRate = totalLogs > 0 ? Math.round((completedLogs / totalLogs) * 100) : 0

  // Per-habit stats
  const habitStats = habits.map((h) => {
    const hLogs = logs.filter((l) => l.habit_id === h.id)
    const hTotal = hLogs.length
    const hCompleted = hLogs.filter((l) => l.completed).length
    const hRate = hTotal > 0 ? Math.round((hCompleted / hTotal) * 100) : 0

    // Streak
    const sorted = hLogs.filter((l) => l.completed).sort((a, b) => new Date(b.log_date) - new Date(a.log_date))
    let streak = 0
    let cursor = new Date()
    for (let i = 0; i < 365; i++) {
      const dStr = cursor.toISOString().split("T")[0]
      if (sorted.find((l) => l.log_date === dStr)) {
        streak++
      } else if (i > 0) {
        break
      }
      cursor.setDate(cursor.getDate() - 1)
    }

    return { ...h, rate: hRate, total: hTotal, completed: hCompleted, streak }
  })

  // Last 7 days trend
  const last7 = []
  for (let i = 6; i >= 0; i--) {
    const d = new Date()
    d.setDate(d.getDate() - i)
    const dStr = d.toISOString().split("T")[0]
    const dayLogs = logs.filter((l) => l.log_date === dStr)
    if (habits.length > 0 && dayLogs.length > 0) {
      const dayCompleted = dayLogs.filter((l) => l.completed).length
      last7.push(Math.round((dayCompleted / habits.length) * 100))
    } else {
      last7.push(0)
    }
  }

  // Generate insights

  // 1. Best performing habit
  if (habitStats.length > 0 && habitStats.some((h) => h.total > 0)) {
    const best = habitStats.filter((h) => h.total > 0).reduce((a, b) => (a.rate > b.rate ? a : b))
    insights.push({
      type: "positive",
      icon: "trophy",
      title: `${best.name} is your strongest habit`,
      text: `You've completed "${best.name}" ${best.rate}% of the time. Keep this momentum going — consistency is the foundation of lasting change.`,
    })
  }

  // 2. Weakest habit
  if (habitStats.length > 1 && habitStats.filter((h) => h.total > 0).length > 1) {
    const withData = habitStats.filter((h) => h.total > 0)
    const worst = withData.reduce((a, b) => (a.rate < b.rate ? a : b))
    if (worst.rate < best.rate) {
      insights.push({
        type: "warning",
        icon: "alert",
        title: `"${worst.name}" needs attention`,
        text: `Your completion rate for "${worst.name}" is ${worst.rate}%. Try breaking it into smaller steps or setting a specific time each day to work on it.`,
      })
    }
  }

  // 3. Trend analysis
  const recent3 = last7.slice(-3).reduce((a, b) => a + b, 0) / 3
  const earlier3 = last7.slice(0, 3).reduce((a, b) => a + b, 0) / 3
  if (recent3 > earlier3 + 10) {
    insights.push({
      type: "positive",
      icon: "trend-up",
      title: "You're trending upward",
      text: `Your completion rate over the last 3 days (${Math.round(recent3)}%) is significantly better than earlier this week (${Math.round(earlier3)}%). You're building real momentum!`,
    })
  } else if (recent3 < earlier3 - 10) {
    insights.push({
      type: "warning",
      icon: "trend-down",
      title: "Slight dip this week",
      text: `Your completion rate dropped from ${Math.round(earlier3)}% to ${Math.round(recent3)}% in recent days. Don't be discouraged — even a small effort tomorrow can restart the upward trend.`,
    })
  }

  // 4. Streak recognition
  const bestStreak = habitStats.reduce((a, b) => (a.streak > b.streak ? a : b))
  if (bestStreak.streak >= 3) {
    insights.push({
      type: "positive",
      icon: "flame",
      title: `${bestStreak.streak}-day streak on ${bestStreak.name}!`,
      text: `You're on a ${bestStreak.streak}-day streak with "${bestStreak.name}". Research shows that maintaining a streak for 21+ days turns a habit into a routine. You're well on your way!`,
    })
  }

  // 5. Overall assessment
  if (overallRate >= 80) {
    insights.push({
      type: "positive",
      icon: "star",
      title: "Outstanding consistency",
      text: `Your overall completion rate is ${overallRate}%. You're in the top tier of habit-builders. Keep challenging yourself to maintain this level.`,
    })
  } else if (overallRate >= 50) {
    insights.push({
      type: "neutral",
      icon: "target",
      title: "Solid progress with room to grow",
      text: `You're completing habits ${overallRate}% of the time. You've built a good foundation — try focusing on your weakest habit to push past 80%.`,
    })
  } else if (totalLogs > 0) {
    insights.push({
      type: "warning",
      icon: "seedling",
      title: "Every journey starts small",
      text: `Your completion rate is ${overallRate}%. Don't worry about perfection — focus on showing up daily. Even one habit completed each day builds the discipline muscle.`,
    })
  }

  // 6. Today's status
  const todayCompleted = logs.filter((l) => l.log_date === today && l.completed).length
  if (todayCompleted === habits.length && habits.length > 0) {
    insights.push({
      type: "positive",
      icon: "check",
      title: "Perfect day!",
      text: "You've completed all your habits today. Take a moment to appreciate your consistency — this is how lasting change happens.",
    })
  } else if (todayCompleted < habits.length && habits.length > 0) {
    const remaining = habits.length - todayCompleted
    insights.push({
      type: "neutral",
      icon: "clock",
      title: `${remaining} habit${remaining > 1 ? "s" : ""} left today`,
      text: `You've completed ${todayCompleted} of ${habits.length} habits today. ${remaining === 1 ? "Just one more to go — finish strong!" : "Keep going, you can do this!"}`,
    })
  }

  // 7. Weekly pattern
  const weekdayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
  const weekdayCounts = [0, 0, 0, 0, 0, 0, 0]
  const weekdayTotals = [0, 0, 0, 0, 0, 0, 0]
  logs.forEach((l) => {
    const day = new Date(l.log_date).getDay()
    weekdayTotals[day]++
    if (l.completed) weekdayCounts[day]++
  })
  const weekdayRates = weekdayCounts.map((c, i) =>
    weekdayTotals[i] > 0 ? Math.round((c / weekdayTotals[i]) * 100) : 0
  )
  const validDays = weekdayRates.filter((r) => r > 0)
  if (validDays.length >= 3) {
    const bestDay = weekdayRates.indexOf(Math.max(...weekdayRates))
    const worstDay = weekdayRates.indexOf(Math.min(...weekdayRates.filter((r) => r > 0)))
    if (bestDay !== worstDay && weekdayRates[bestDay] > weekdayRates[worstDay] + 20) {
      insights.push({
        type: "neutral",
        icon: "calendar",
        title: `${weekdayNames[bestDay]}s are your best days`,
        text: `You complete ${weekdayRates[bestDay]}% of habits on ${weekdayNames[bestDay]}s, but only ${weekdayRates[worstDay]}% on ${weekdayNames[worstDay]}s. Consider what makes ${weekdayNames[bestDay]} work for you and try applying it to ${weekdayNames[worstDay]}.`,
      })
    }
  }

  return insights.slice(0, 6)
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")
    const authHeader = req.headers.get("Authorization")

    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: "Missing authorization header" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      )
    }

    // Create client with user's token to identify them
    const supabase = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY"), {
      global: { headers: { Authorization: authHeader } },
    })

    const { data: { user }, error: userError } = await supabase.auth.getUser()
    if (userError || !user) {
      return new Response(
        JSON.stringify({ error: "Unauthorized" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      )
    }

    // Use service role client to fetch data
    const adminClient = createClient(supabaseUrl, serviceKey)

    const { data: habits } = await adminClient
      .from("habits")
      .select("*")
      .eq("user_id", user.id)

    const { data: logs } = await adminClient
      .from("habit_logs")
      .select("*")
      .eq("user_id", user.id)

    const insights = generateInsights(habits || [], logs || [])

    return new Response(
      JSON.stringify({ insights }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    )
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err.message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    )
  }
})

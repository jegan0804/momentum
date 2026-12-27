import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../lib/authContext";
import Layout from "../components/Layout";

const API_URL = "/api";

async function apiRequest(endpoint) {
  const token = localStorage.getItem("momentum_token");

  const response = await fetch(`${API_URL}${endpoint}`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || "Unable to load analytics");
  }

  return data;
}

function getDateString(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

export default function Analytics() {
  const { user } = useAuth();

  const [habits, setHabits] = useState([]);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    loadAnalytics();
  }, []);

  async function loadAnalytics() {
    try {
      setLoading(true);
      setError("");

      const [habitData, logData] = await Promise.all([
        apiRequest("/habits"),
        apiRequest("/habit-logs"),
      ]);

      setHabits(habitData);
      setLogs(logData);
    } catch (err) {
      console.error(err);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const activeHabits = useMemo(
    () => habits.filter((habit) => habit.active),
    [habits]
  );

  const completedLogs = useMemo(
    () => logs.filter((log) => Boolean(log.completed)),
    [logs]
  );

  const totalCompletions = completedLogs.length;

  const last7Days = useMemo(() => {
    const days = [];

    for (let i = 6; i >= 0; i--) {
      const date = new Date();
      date.setHours(0, 0, 0, 0);
      date.setDate(date.getDate() - i);

      const dateString = getDateString(date);

      const completed = activeHabits.filter((habit) =>
        completedLogs.some(
          (log) =>
            log.habit_id === habit.id &&
            String(log.log_date).slice(0, 10) === dateString
        )
      ).length;

      days.push({
        date: dateString,
        completed,
        label: date.toLocaleDateString(undefined, {
          weekday: "short",
        }),
      });
    }

    return days;
  }, [activeHabits, completedLogs]);

  const weeklyCompletions = last7Days.reduce(
    (sum, day) => sum + day.completed,
    0
  );

  const possibleCompletions =
    activeHabits.length * 7;

  const weeklyRate =
    possibleCompletions > 0
      ? Math.round(
          (weeklyCompletions / possibleCompletions) * 100
        )
      : 0;

  const habitPerformance = useMemo(() => {
    return activeHabits.map((habit) => ({
      ...habit,
      count: completedLogs.filter(
        (log) => log.habit_id === habit.id
      ).length,
    }));
  }, [activeHabits, completedLogs]);

  if (loading) {
    return (
      <div className="loading-screen">
        Loading analytics...
      </div>
    );
  }

  return (
    <Layout>
      <div className="analytics-header">
        <h1>Analytics</h1>
        <p>{user?.email}</p>
      </div>

      {error && (
        <div
          className="auth-error"
          style={{ marginBottom: "24px" }}
        >
          {error}
        </div>
      )}

      {activeHabits.length === 0 ? (
        <div className="analytics-empty">
          <h3>No data yet</h3>
          <p>
            Create some habits and start completing them
            to see your analytics.
          </p>
        </div>
      ) : (
        <>
          <div className="dashboard-stats">
            <div className="stat-card">
              <div className="stat-label">
                Total completions
              </div>
              <div className="stat-value neon">
                {totalCompletions}
              </div>
            </div>

            <div className="stat-card">
              <div className="stat-label">
                Active habits
              </div>
              <div className="stat-value">
                {activeHabits.length}
              </div>
            </div>

            <div className="stat-card">
              <div className="stat-label">
                7-day completion
              </div>
              <div className="stat-value neon">
                {weeklyRate}%
              </div>
            </div>
          </div>

          <div className="chart-grid">
            <section className="chart-card">
              <h3>Last 7 days</h3>

              <div
                className="chart-container"
                style={{
                  display: "flex",
                  alignItems: "flex-end",
                  gap: "12px",
                  paddingBottom: "10px",
                }}
              >
                {last7Days.map((day) => {
                  const max =
                    Math.max(activeHabits.length, 1);

                  const height =
                    (day.completed / max) * 220;

                  return (
                    <div
                      key={day.date}
                      style={{
                        flex: 1,
                        height: "100%",
                        display: "flex",
                        flexDirection: "column",
                        justifyContent: "flex-end",
                        alignItems: "center",
                        gap: "8px",
                      }}
                    >
                      <span
                        style={{
                          color: "var(--text-muted)",
                          fontSize: "0.75rem",
                        }}
                      >
                        {day.completed}
                      </span>

                      <div
                        style={{
                          width: "100%",
                          maxWidth: "45px",
                          height: `${Math.max(
                            height,
                            6
                          )}px`,
                          background: "var(--neon)",
                          borderRadius: "6px 6px 2px 2px",
                          boxShadow:
                            "0 0 12px var(--neon-glow)",
                          transition:
                            "height 0.3s ease",
                        }}
                      />

                      <span
                        style={{
                          color: "var(--text-muted)",
                          fontSize: "0.75rem",
                        }}
                      >
                        {day.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="chart-card">
              <h3>Habit performance</h3>

              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "18px",
                }}
              >
                {habitPerformance.map((habit) => {
                  const percentage =
                    totalCompletions > 0
                      ? Math.round(
                          (habit.count /
                            totalCompletions) *
                            100
                        )
                      : 0;

                  return (
                    <div key={habit.id}>
                      <div
                        style={{
                          display: "flex",
                          justifyContent:
                            "space-between",
                          marginBottom: "8px",
                        }}
                      >
                        <span>{habit.name}</span>

                        <span
                          style={{
                            color: "var(--text-muted)",
                            fontSize: "0.85rem",
                          }}
                        >
                          {habit.count}
                        </span>
                      </div>

                      <div
                        style={{
                          height: "7px",
                          background:
                            "var(--border)",
                          borderRadius: "10px",
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            width: `${percentage}%`,
                            height: "100%",
                            background:
                              habit.color ||
                              "var(--neon)",
                            borderRadius: "10px",
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        </>
      )}
    </Layout>
  );
}
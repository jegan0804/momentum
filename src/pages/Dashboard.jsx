import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../lib/authContext";
import Layout from "../components/Layout";

const API_URL = "/api";

function getToken() {
  return localStorage.getItem("momentum_token");
}

async function apiRequest(endpoint, options = {}) {
  const token = getToken();

  const response = await fetch(API_URL + endpoint, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(options.headers || {}),
    },
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || "Something went wrong");
  }

  return data;
}

function getToday() {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return year + "-" + month + "-" + day;
}

function getDateLabel() {
  return new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

function calculateStreak(habit, logs) {
  const habitLogs = logs
    .filter(function (log) {
      return (
        String(log.habit_id) === String(habit.id) &&
        Number(log.completed) === 1
      );
    })
    .map(function (log) {
      return String(log.log_date).slice(0, 10);
    });

  const uniqueDates = Array.from(new Set(habitLogs)).sort().reverse();

  if (uniqueDates.length === 0) {
    return 0;
  }

  let streak = 0;
  let currentDate = new Date();

  // Today isn't over yet: if it isn't ticked, count back from yesterday
  if (uniqueDates[0] !== getToday()) {
    currentDate.setDate(currentDate.getDate() - 1);
  }

  for (let i = 0; i < uniqueDates.length; i++) {
    const expectedDate = new Date(currentDate);
    expectedDate.setDate(expectedDate.getDate() - streak);

    const year = expectedDate.getFullYear();
    const month = String(expectedDate.getMonth() + 1).padStart(2, "0");
    const day = String(expectedDate.getDate()).padStart(2, "0");
    const expectedString = year + "-" + month + "-" + day;

    if (uniqueDates[i] === expectedString) {
      streak++;
    } else {
      break;
    }
  }

  return streak;
}

export default function Dashboard() {
  const { user } = useAuth();

  const [habits, setHabits] = useState([]);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [habitName, setHabitName] = useState("");
  const [saving, setSaving] = useState(false);

  const today = getToday();

  async function loadDashboard() {
    try {
      setLoading(true);
      setError("");

      const results = await Promise.all([
        apiRequest("/habits"),
        apiRequest("/habit-logs"),
      ]);

      setHabits(Array.isArray(results[0]) ? results[0] : []);
      setLogs(Array.isArray(results[1]) ? results[1] : []);
    } catch (err) {
      setError(err.message || "Failed to load dashboard.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(function () {
    loadDashboard();
  }, []);

  async function addHabit(event) {
    event.preventDefault();

    if (!habitName.trim()) {
      return;
    }

    try {
      setSaving(true);

      const newHabit = await apiRequest("/habits", {
        method: "POST",
        body: JSON.stringify({
          name: habitName.trim(),
        }),
      });

      setHabits(function (currentHabits) {
        return [...currentHabits, newHabit];
      });

      setHabitName("");
      setShowModal(false);
    } catch (err) {
      setError(err.message || "Failed to add habit.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleHabit(habitId) {
    try {
      setError("");

      const existingLog = logs.find(function (log) {
        return (
          String(log.habit_id) === String(habitId) &&
          String(log.log_date).slice(0, 10) === today
        );
      });

      const currentlyCompleted =
        existingLog && Number(existingLog.completed) === 1;

      const completed = !currentlyCompleted;

      const updatedLog = await apiRequest(
        "/habit-logs/" + habitId + "/" + today,
        {
          method: "PUT",
          body: JSON.stringify({
            completed: completed,
          }),
        }
      );

      setLogs(function (currentLogs) {
        const existingIndex = currentLogs.findIndex(function (log) {
          return (
            String(log.habit_id) === String(habitId) &&
            String(log.log_date).slice(0, 10) === today
          );
        });

        if (existingIndex === -1) {
          return [...currentLogs, updatedLog];
        }

        return currentLogs.map(function (log, index) {
          if (index === existingIndex) {
            return updatedLog;
          }

          return log;
        });
      });
    } catch (err) {
      setError(err.message || "Failed to update habit.");
    }
  }

  async function deleteHabit(habitId) {
    try {
      await apiRequest("/habits/" + habitId, {
        method: "DELETE",
      });

      setHabits(function (currentHabits) {
        return currentHabits.filter(function (habit) {
          return String(habit.id) !== String(habitId);
        });
      });

      setLogs(function (currentLogs) {
        return currentLogs.filter(function (log) {
          return String(log.habit_id) !== String(habitId);
        });
      });
    } catch (err) {
      setError(err.message || "Failed to delete habit.");
    }
  }

  function isCompletedToday(habitId) {
    const log = logs.find(function (item) {
      return (
        String(item.habit_id) === String(habitId) &&
        String(item.log_date).slice(0, 10) === today
      );
    });

    return Boolean(log && Number(log.completed) === 1);
  }

  const completedToday = useMemo(function () {
    return habits.filter(function (habit) {
      return isCompletedToday(habit.id);
    }).length;
  }, [habits, logs, today]);

  const totalHabits = habits.length;

  const completionPercentage =
    totalHabits > 0
      ? Math.round((completedToday / totalHabits) * 100)
      : 0;

  const totalStreak = useMemo(function () {
    if (habits.length === 0) {
      return 0;
    }

    return Math.max.apply(
      null,
      habits.map(function (habit) {
        return calculateStreak(habit, logs);
      })
    );
  }, [habits, logs]);

  if (loading) {
    return (
      <Layout>
        <div className="loading-screen">Loading...</div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="dashboard">
        <div className="dashboard-header">
          <div>
            <h1>
              Good to see you, {user?.username || user?.email}
            </h1>

            <p className="dashboard-date">{getDateLabel()}</p>
          </div>
        </div>

        {error && <div className="auth-error">{error}</div>}

        <div className="dashboard-stats">
          <div className="stat-card">
            <div className="stat-label">Completed today</div>
            <div className="stat-value neon">
              {completedToday}/{totalHabits}
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-label">Completion rate</div>
            <div className="stat-value neon">
              {completionPercentage}%
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-label">Best streak</div>
            <div className="stat-value neon">
              {totalStreak}
            </div>
          </div>
        </div>

        <div className="section-header">
          <h2>Today's Habits</h2>

          <button
            className="add-habit-btn"
            onClick={function () {
              setShowModal(true);
            }}
          >
            + Add Habit
          </button>
        </div>

        {habits.length === 0 ? (
          <div className="empty-state">
            <p>No habits yet.</p>
            <p>Add your first habit to get started.</p>
          </div>
        ) : (
          <div className="habit-list">
            {habits.map(function (habit) {
              const completed = isCompletedToday(habit.id);
              const streak = calculateStreak(habit, logs);

              return (
                <div
                  className={"habit-item" + (completed ? " completed" : "")}
                  key={habit.id}
                >
                  <button
                    className={
                      "habit-checkbox" + (completed ? " checked" : "")
                    }
                    onClick={function () {
                      toggleHabit(habit.id);
                    }}
                    aria-label={
                      completed
                        ? "Mark " + habit.name + " incomplete"
                        : "Mark " + habit.name + " complete"
                    }
                  >
                    {completed && (
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="3"
                      >
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    )}
                  </button>

                  <div className="habit-info">
                    <div className="habit-name">{habit.name}</div>

                    <div className="habit-streak">
                      <span className="streak-count">
                        🔥 {streak} day{streak === 1 ? "" : "s"}
                      </span>
                    </div>
                  </div>

                  <div className="habit-actions">
                    <button
                      className="habit-action-btn danger"
                      onClick={function () {
                        deleteHabit(habit.id);
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {showModal && (
          <div
            className="modal-overlay"
            onClick={function () {
              setShowModal(false);
            }}
          >
            <div
              className="modal"
              onClick={function (event) {
                event.stopPropagation();
              }}
            >
              <h2>Add Habit</h2>

              <form onSubmit={addHabit}>
                <input
                  className="auth-input"
                  type="text"
                  placeholder="Habit name"
                  value={habitName}
                  onChange={function (event) {
                    setHabitName(event.target.value);
                  }}
                  autoFocus
                />

                <div className="modal-actions">
                  <button
                    type="button"
                    className="habit-action-btn"
                    onClick={function () {
                      setShowModal(false);
                    }}
                  >
                    Cancel
                  </button>

                  <button
                    type="submit"
                    className="add-habit-btn"
                    disabled={saving}
                  >
                    {saving ? "Adding..." : "Add Habit"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}
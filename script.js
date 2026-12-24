/* ==========================================================================
   SkyPulse — Live Weather Dashboard
   Open-Meteo Geocoding + Forecast API (No API key required)
   Vanilla JavaScript with safe DOM manipulation & localStorage persistence
   ========================================================================== */

(() => {
  "use strict";

  const GEOCODING_API = "https://geocoding-api.open-meteo.com/v1/search";
  const WEATHER_API = "https://api.open-meteo.com/v1/forecast";
  const STORAGE_KEY = "skypulse_last_city_v1";
  const DEFAULT_CITY = "Chennai";
  const REQUEST_TIMEOUT_MS = 12000;

  // ==========================================================================
  // DOM References
  // ==========================================================================
  const dom = {
    body: document.body,
    form: document.getElementById("searchForm"),
    cityInput: document.getElementById("cityInput"),
    clearInputBtn: document.getElementById("clearInputBtn"),
    searchBtn: document.getElementById("searchBtn"),
    searchBtnLabel: document.getElementById("searchBtnLabel"),
    quickCities: document.getElementById("quickCities"),
    chipButtons: Array.from(document.querySelectorAll(".chip-btn")),
    selectedCityLabel: document.getElementById("selectedCityLabel"),

    liveStatusPill: document.getElementById("liveStatusPill"),
    liveStatusText: document.getElementById("liveStatusText"),

    errorBanner: document.getElementById("errorBanner"),
    errorTitle: document.getElementById("errorTitle"),
    errorMessage: document.getElementById("errorMessage"),
    retryBtn: document.getElementById("retryBtn"),
    dismissErrorBtn: document.getElementById("dismissErrorBtn"),

    loadingSection: document.getElementById("loadingSection"),
    loadingMessage: document.getElementById("loadingMessage"),
    emptyState: document.getElementById("emptyState"),
    weatherContent: document.getElementById("weatherContent"),

    cityName: document.getElementById("cityName"),
    countryBadge: document.getElementById("countryBadge"),
    locationSubtitle: document.getElementById("locationSubtitle"),
    currentIconContainer: document.getElementById("currentIconContainer"),
    currentTemp: document.getElementById("currentTemp"),
    weatherCondition: document.getElementById("weatherCondition"),
    feelsLikeInline: document.getElementById("feelsLikeInline"),
    dayNightLabel: document.getElementById("dayNightLabel"),

    maxTemp: document.getElementById("maxTemp"),
    minTemp: document.getElementById("minTemp"),
    feelsLike: document.getElementById("feelsLike"),
    windSpeed: document.getElementById("windSpeed"),
    humidity: document.getElementById("humidity"),
    precipChance: document.getElementById("precipChance"),

    forecastGrid: document.getElementById("forecastGrid"),
    lastUpdated: document.getElementById("lastUpdated"),
    coordsLabel: document.getElementById("coordsLabel"),
    refreshBtn: document.getElementById("refreshBtn"),
  };

  // ==========================================================================
  // Application State
  // ==========================================================================
  const state = {
    isLoading: false,
    currentCity: null, // { name, country, countryCode, admin1, latitude, longitude }
    lastAttemptedQuery: "",
    hasRenderedData: false,
  };

  // ==========================================================================
  // Custom Error Types for Clear Messaging
  // ==========================================================================
  class WeatherAppError extends Error {
    constructor(title, message, code = "GENERIC", retryable = false) {
      super(message);
      this.name = "WeatherAppError";
      this.title = title;
      this.code = code;
      this.retryable = retryable;
    }
  }

  // ==========================================================================
  // Open-Meteo Weather Code Mapping (WMO 4677)
  // ==========================================================================
  const WEATHER_CODE_MAP = {
    0: { label: "Clear sky", icon: "clear", themeDay: "clear-day", themeNight: "clear-night" },
    1: { label: "Mainly clear", icon: "mainly-clear", themeDay: "clear-day", themeNight: "clear-night" },
    2: { label: "Partly cloudy", icon: "partly-cloudy", themeDay: "clear-day", themeNight: "clear-night" },
    3: { label: "Overcast", icon: "overcast", themeDay: "cloudy", themeNight: "cloudy" },
    45: { label: "Fog", icon: "fog", themeDay: "fog", themeNight: "fog" },
    48: { label: "Depositing rime fog", icon: "fog", themeDay: "fog", themeNight: "fog" },
    51: { label: "Light drizzle", icon: "drizzle", themeDay: "rain", themeNight: "rain" },
    53: { label: "Moderate drizzle", icon: "drizzle", themeDay: "rain", themeNight: "rain" },
    55: { label: "Dense drizzle", icon: "drizzle", themeDay: "rain", themeNight: "rain" },
    56: { label: "Light freezing drizzle", icon: "drizzle", themeDay: "snow", themeNight: "snow" },
    57: { label: "Dense freezing drizzle", icon: "drizzle", themeDay: "snow", themeNight: "snow" },
    61: { label: "Slight rain", icon: "rain", themeDay: "rain", themeNight: "rain" },
    63: { label: "Moderate rain", icon: "rain", themeDay: "rain", themeNight: "rain" },
    65: { label: "Heavy rain", icon: "heavy-rain", themeDay: "rain", themeNight: "rain" },
    66: { label: "Light freezing rain", icon: "rain", themeDay: "snow", themeNight: "snow" },
    67: { label: "Heavy freezing rain", icon: "heavy-rain", themeDay: "snow", themeNight: "snow" },
    71: { label: "Slight snow", icon: "snow", themeDay: "snow", themeNight: "snow" },
    73: { label: "Moderate snow", icon: "snow", themeDay: "snow", themeNight: "snow" },
    75: { label: "Heavy snow", icon: "snow", themeDay: "snow", themeNight: "snow" },
    77: { label: "Snow grains", icon: "snow", themeDay: "snow", themeNight: "snow" },
    80: { label: "Slight rain showers", icon: "rain", themeDay: "rain", themeNight: "rain" },
    81: { label: "Moderate rain showers", icon: "rain", themeDay: "rain", themeNight: "rain" },
    82: { label: "Violent rain showers", icon: "heavy-rain", themeDay: "storm", themeNight: "storm" },
    85: { label: "Slight snow showers", icon: "snow", themeDay: "snow", themeNight: "snow" },
    86: { label: "Heavy snow showers", icon: "snow", themeDay: "snow", themeNight: "snow" },
    95: { label: "Thunderstorm", icon: "thunderstorm", themeDay: "storm", themeNight: "storm" },
    96: { label: "Thunderstorm with hail", icon: "thunderstorm", themeDay: "storm", themeNight: "storm" },
    99: { label: "Severe thunderstorm", icon: "thunderstorm", themeDay: "storm", themeNight: "storm" },
  };

  function getWeatherMeta(code) {
    return (
      WEATHER_CODE_MAP[code] || {
        label: "Variable conditions",
        icon: "partly-cloudy",
        themeDay: "cloudy",
        themeNight: "cloudy",
      }
    );
  }

  // ==========================================================================
  // Safe SVG Weather Icon Factory (No innerHTML with dynamic data)
  // ==========================================================================
  const SVG_NS = "http://www.w3.org/2000/svg";
  let iconUidCounter = 0;

  function svgEl(tag, attrs = {}) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attrs)) {
      el.setAttribute(key, String(value));
    }
    return el;
  }

  function createLinearGradient(id, stops, coords = { x1: "0%", y1: "0%", x2: "100%", y2: "100%" }) {
    const grad = svgEl("linearGradient", { id, ...coords });
    for (const [offset, color] of stops) {
      grad.appendChild(svgEl("stop", { offset, "stop-color": color }));
    }
    return grad;
  }

  function createCloudPath(fill, opacity = 1, scale = 1, tx = 0, ty = 0) {
    return svgEl("path", {
      d: "M17 44H44C49.52 44 54 39.52 54 34C54 28.78 49.99 24.5 44.89 24.04C42.9 18.75 37.8 15 31.8 15C24.18 15 18 21.18 18 28.8C18 29.06 18.01 29.32 18.03 29.58C13.48 30.48 10 34.48 10 39.3C10 41.9 12.1 44 17 44Z",
      fill,
      opacity,
      transform: `translate(${tx} ${ty}) scale(${scale})`,
    });
  }

  function createSunGroup(gradId, cx = 32, cy = 32, r = 12, rayLength = 6) {
    const g = svgEl("g");
    const rayAngles = [0, 45, 90, 135, 180, 225, 270, 315];
    for (const deg of rayAngles) {
      const rad = (deg * Math.PI) / 180;
      const r1 = r + 3.5;
      const r2 = r1 + rayLength;
      g.appendChild(
        svgEl("line", {
          x1: (cx + Math.cos(rad) * r1).toFixed(2),
          y1: (cy + Math.sin(rad) * r1).toFixed(2),
          x2: (cx + Math.cos(rad) * r2).toFixed(2),
          y2: (cy + Math.sin(rad) * r2).toFixed(2),
          stroke: "#FDE047",
          "stroke-width": 2.6,
          "stroke-linecap": "round",
          opacity: 0.92,
        })
      );
    }
    g.appendChild(svgEl("circle", { cx, cy, r, fill: `url(#${gradId})` }));
    return g;
  }

  function createMoonGroup(gradId, cx = 32, cy = 32) {
    const g = svgEl("g");
    g.appendChild(
      svgEl("path", {
        d: `M${cx + 8} ${cy - 14}A15 15 0 1 0 ${cx + 16} ${cy + 8}A12 12 0 1 1 ${cx + 8} ${cy - 14}Z`,
        fill: `url(#${gradId})`,
      })
    );
    g.appendChild(svgEl("circle", { cx: cx + 14, cy: cy - 11, r: 1.6, fill: "#FEF9C3", opacity: 0.95 }));
    g.appendChild(svgEl("circle", { cx: cx + 19, cy: cy - 3, r: 1.2, fill: "#E0F2FE", opacity: 0.85 }));
    return g;
  }

  function createWeatherIcon(iconType, isDay = true) {
    const uid = `wi_${++iconUidCounter}`;
    const svg = svgEl("svg", {
      viewBox: "0 0 64 64",
      fill: "none",
      role: "img",
      "aria-hidden": "true",
    });

    const defs = svgEl("defs");
    defs.appendChild(
      createLinearGradient(`${uid}_sun`, [
        ["0%", "#FEF08A"],
        ["55%", "#FACC15"],
        ["100%", "#F59E0B"],
      ])
    );
    defs.appendChild(
      createLinearGradient(`${uid}_moon`, [
        ["0%", "#FEF9C3"],
        ["100%", "#CBD5E1"],
      ])
    );
    defs.appendChild(
      createLinearGradient(`${uid}_cloudLight`, [
        ["0%", "#FFFFFF"],
        ["100%", "#CBD5E1"],
      ], { x1: "0%", y1: "0%", x2: "0%", y2: "100%" })
    );
    defs.appendChild(
      createLinearGradient(`${uid}_cloudDark`, [
        ["0%", "#CBD5E1"],
        ["100%", "#64748B"],
      ], { x1: "0%", y1: "0%", x2: "0%", y2: "100%" })
    );
    defs.appendChild(
      createLinearGradient(`${uid}_drop`, [
        ["0%", "#7DD3FC"],
        ["100%", "#0284C7"],
      ], { x1: "0%", y1: "0%", x2: "0%", y2: "100%" })
    );
    svg.appendChild(defs);

    switch (iconType) {
      case "clear":
        if (isDay) {
          svg.appendChild(createSunGroup(`${uid}_sun`, 32, 32, 13, 6.5));
        } else {
          svg.appendChild(createMoonGroup(`${uid}_moon`, 29, 32));
        }
        break;

      case "mainly-clear":
        if (isDay) {
          svg.appendChild(createSunGroup(`${uid}_sun`, 36, 24, 10, 4.5));
        } else {
          svg.appendChild(createMoonGroup(`${uid}_moon`, 37, 24));
        }
        svg.appendChild(createCloudPath(`url(#${uid}_cloudLight)`, 0.96, 0.78, 1, 16));
        break;

      case "partly-cloudy":
        if (isDay) {
          svg.appendChild(createSunGroup(`${uid}_sun`, 40, 22, 10, 4));
        } else {
          svg.appendChild(createMoonGroup(`${uid}_moon`, 40, 22));
        }
        svg.appendChild(createCloudPath(`url(#${uid}_cloudLight)`, 0.98, 0.88, -1, 10));
        break;

      case "overcast":
        svg.appendChild(createCloudPath(`url(#${uid}_cloudDark)`, 0.75, 0.72, 14, 4));
        svg.appendChild(createCloudPath(`url(#${uid}_cloudLight)`, 0.96, 0.92, -1, 9));
        break;

      case "fog":
        svg.appendChild(createCloudPath(`url(#${uid}_cloudLight)`, 0.9, 0.84, 2, 2));
        [
          { x1: 12, x2: 52, y: 44, op: 0.78 },
          { x1: 16, x2: 48, y: 50, op: 0.58 },
          { x1: 20, x2: 44, y: 56, op: 0.42 },
        ].forEach(({ x1, x2, y, op }) => {
          svg.appendChild(
            svgEl("line", {
              x1,
              y1: y,
              x2,
              y2: y,
              stroke: "#E2E8F0",
              "stroke-width": 3.2,
              "stroke-linecap": "round",
              opacity: op,
            })
          );
        });
        break;

      case "drizzle":
        svg.appendChild(createCloudPath(`url(#${uid}_cloudLight)`, 0.96, 0.86, 1, 2));
        [
          [22, 46],
          [32, 49],
          [42, 46],
        ].forEach(([cx, cy]) => {
          svg.appendChild(
            svgEl("line", {
              x1: cx,
              y1: cy,
              x2: cx - 2,
              y2: cy + 6,
              stroke: `url(#${uid}_drop)`,
              "stroke-width": 2.8,
              "stroke-linecap": "round",
            })
          );
        });
        break;

      case "rain":
      case "heavy-rain": {
        const heavy = iconType === "heavy-rain";
        if (heavy) {
          svg.appendChild(createCloudPath(`url(#${uid}_cloudDark)`, 0.92, 0.9, 1, 0));
        } else {
          svg.appendChild(createCloudPath(`url(#${uid}_cloudDark)`, 0.65, 0.68, 16, -2));
          svg.appendChild(createCloudPath(`url(#${uid}_cloudLight)`, 0.97, 0.88, 0, 2));
        }
        const drops = heavy ? [18, 27, 36, 45] : [21, 32, 43];
        drops.forEach((x, idx) => {
          const yStart = idx % 2 === 0 ? 44 : 47;
          svg.appendChild(
            svgEl("line", {
              x1: x,
              y1: yStart,
              x2: x - 3.5,
              y2: yStart + (heavy ? 12 : 9),
              stroke: `url(#${uid}_drop)`,
              "stroke-width": heavy ? 3.2 : 3,
              "stroke-linecap": "round",
            })
          );
        });
        break;
      }

      case "snow":
        svg.appendChild(createCloudPath(`url(#${uid}_cloudLight)`, 0.96, 0.86, 1, 2));
        [
          [21, 47],
          [32, 52],
          [43, 47],
          [26, 56],
          [38, 56],
        ].forEach(([cx, cy], idx) => {
          svg.appendChild(
            svgEl("circle", {
              cx,
              cy,
              r: idx < 3 ? 2.6 : 2,
              fill: "#E0F2FE",
              opacity: idx < 3 ? 0.95 : 0.78,
            })
          );
        });
        break;

      case "thunderstorm":
        svg.appendChild(createCloudPath(`url(#${uid}_cloudDark)`, 0.95, 0.9, 0, -1));
        svg.appendChild(
          svgEl("path", {
            d: "M34 39L26 51H32L29 60L41 47H34.5L38 39H34Z",
            fill: "#FDE047",
            stroke: "#F59E0B",
            "stroke-width": 0.9,
            "stroke-linejoin": "round",
          })
        );
        svg.appendChild(
          svgEl("line", {
            x1: 20,
            y1: 45,
            x2: 17,
            y2: 53,
            stroke: "#7DD3FC",
            "stroke-width": 2.6,
            "stroke-linecap": "round",
          })
        );
        svg.appendChild(
          svgEl("line", {
            x1: 46,
            y1: 45,
            x2: 43,
            y2: 53,
            stroke: "#7DD3FC",
            "stroke-width": 2.6,
            "stroke-linecap": "round",
          })
        );
        break;

      default:
        svg.appendChild(createCloudPath(`url(#${uid}_cloudLight)`, 0.96, 0.9, 0, 8));
    }

    return svg;
  }

  // ==========================================================================
  // Fetch Helper with Timeout & Error Translation
  // ==========================================================================
  async function fetchJson(url, friendlyErrorTitle) {
    const controller = new AbortController();
    const timerId = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    let response;
    try {
      response = await fetch(url, {
        signal: controller.signal,
        headers: { Accept: "application/json" },
      });
    } catch (error) {
      if (error.name === "AbortError") {
        throw new WeatherAppError(
          "Request timed out",
          "The weather service took too long to respond. Please check your connection and try again.",
          "TIMEOUT",
          true
        );
      }
      throw new WeatherAppError(
        "Network error",
        "Unable to reach the Open-Meteo weather service. Check your internet connection and try again.",
        "NETWORK",
        true
      );
    } finally {
      window.clearTimeout(timerId);
    }

    if (!response.ok) {
      throw new WeatherAppError(
        friendlyErrorTitle,
        `The server responded with HTTP ${response.status}. Please try again in a moment.`,
        `HTTP_${response.status}`,
        true
      );
    }

    try {
      return await response.json();
    } catch {
      throw new WeatherAppError(
        friendlyErrorTitle,
        "Received an unexpected response format from the weather service.",
        "PARSE",
        true
      );
    }
  }

  // ==========================================================================
  // Required API Functions: findCity(name) & getWeather(lat, lon)
  // ==========================================================================

  /**
   * Geocodes a city name using the Open-Meteo Geocoding API.
   * @param {string} name - City name entered by the user.
   * @returns {Promise<object>} Normalized city metadata object.
   */
  async function findCity(name) {
    const query = String(name || "").trim();
    if (!query) {
      throw new WeatherAppError(
        "City name required",
        "Please enter a city name before searching.",
        "EMPTY_INPUT",
        false
      );
    }

    const url =
      `${GEOCODING_API}?name=${encodeURIComponent(query)}` +
      `&count=5&language=en&format=json`;

    const data = await fetchJson(url, "Geocoding failed");

    if (!data || !Array.isArray(data.results) || data.results.length === 0) {
      throw new WeatherAppError(
        "City not found",
        `We couldn't find a city matching "${query}". Try checking the spelling or searching a nearby major city.`,
        "NOT_FOUND",
        false
      );
    }

    // Prefer an exact case-insensitive name match; otherwise use the top-ranked result
    const lowerQuery = query.toLowerCase();
    const match =
      data.results.find((item) => item.name && item.name.toLowerCase() === lowerQuery) ||
      data.results[0];

    if (typeof match.latitude !== "number" || typeof match.longitude !== "number") {
      throw new WeatherAppError(
        "Invalid location data",
        "The geocoding service did not return valid coordinates for that city.",
        "INVALID_COORDS",
        true
      );
    }

    return {
      name: match.name || query,
      country: match.country || "",
      countryCode: match.country_code || "",
      admin1: match.admin1 || "",
      latitude: match.latitude,
      longitude: match.longitude,
    };
  }

  /**
   * Fetches live current weather and 5-day daily forecast from Open-Meteo.
   * @param {number} lat - Latitude coordinate.
   * @param {number} lon - Longitude coordinate.
   * @returns {Promise<object>} Open-Meteo weather JSON response.
   */
  async function getWeather(lat, lon) {
    if (typeof lat !== "number" || typeof lon !== "number" || Number.isNaN(lat) || Number.isNaN(lon)) {
      throw new WeatherAppError(
        "Invalid coordinates",
        "Unable to fetch weather without valid latitude and longitude.",
        "INVALID_COORDS",
        false
      );
    }

    const url =
      `${WEATHER_API}?latitude=${encodeURIComponent(lat)}` +
      `&longitude=${encodeURIComponent(lon)}` +
      `&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max` +
      `&timezone=auto&forecast_days=5`;

    const data = await fetchJson(url, "Weather request failed");

    if (!data || !data.current || !data.daily || !Array.isArray(data.daily.time)) {
      throw new WeatherAppError(
        "Incomplete weather data",
        "The weather service returned incomplete forecast information. Please try again.",
        "INCOMPLETE_DATA",
        true
      );
    }

    return data;
  }

  // ==========================================================================
  // localStorage Persistence
  // ==========================================================================
  function saveLastCity(city) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(city));
    } catch {
      // Ignore storage quota or privacy-mode restrictions gracefully
    }
  }

  function loadLastCity() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (
        parsed &&
        typeof parsed.name === "string" &&
        typeof parsed.latitude === "number" &&
        typeof parsed.longitude === "number"
      ) {
        return parsed;
      }
      return null;
    } catch {
      return null;
    }
  }

  // ==========================================================================
  // Formatting Helpers
  // ==========================================================================
  function formatTemp(value) {
    if (typeof value !== "number" || Number.isNaN(value)) return "--";
    return Math.round(value);
  }

  function formatWind(value) {
    if (typeof value !== "number" || Number.isNaN(value)) return "-- km/h";
    return `${value.toFixed(1)} km/h`;
  }

  function formatPercent(value) {
    if (typeof value !== "number" || Number.isNaN(value)) return "--%";
    return `${Math.round(value)}%`;
  }

  function formatCoords(lat, lon) {
    const latDir = lat >= 0 ? "N" : "S";
    const lonDir = lon >= 0 ? "E" : "W";
    return `${Math.abs(lat).toFixed(2)}° ${latDir}, ${Math.abs(lon).toFixed(2)}° ${lonDir}`;
  }

  function parseIsoDateLocal(isoDateStr) {
    // Parse YYYY-MM-DD safely without UTC day-shift bugs
    const parts = String(isoDateStr).split("-").map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return new Date();
    return new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0);
  }

  function formatForecastDay(isoDateStr, index) {
    if (index === 0) return "Today";
    const date = parseIsoDateLocal(isoDateStr);
    return date.toLocaleDateString("en-US", { weekday: "short" });
  }

  function formatForecastDate(isoDateStr) {
    const date = parseIsoDateLocal(isoDateStr);
    return date.toLocaleDateString("en-US", { day: "numeric", month: "short" });
  }

  function formatTimestamp(date) {
    return date.toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  }

  function formatCityLocationString(city) {
    const parts = [city.name];
    if (city.admin1 && city.admin1.toLowerCase() !== city.name.toLowerCase()) {
      parts.push(city.admin1);
    }
    if (city.country) {
      parts.push(city.country);
    }
    return parts.join(", ");
  }

  // ==========================================================================
  // UI State Helpers
  // ==========================================================================
  function setStatusPill(mode, text) {
    dom.liveStatusPill.classList.remove("is-loading", "is-error");
    if (mode === "loading") dom.liveStatusPill.classList.add("is-loading");
    if (mode === "error") dom.liveStatusPill.classList.add("is-error");
    dom.liveStatusText.textContent = text;
  }

  function setLoading(isLoading, message = "Fetching live weather data...") {
    state.isLoading = isLoading;
    dom.searchBtn.disabled = isLoading;
    dom.searchBtn.classList.toggle("is-loading", isLoading);
    dom.searchBtn.setAttribute("aria-busy", String(isLoading));
    dom.searchBtnLabel.textContent = isLoading ? "Searching..." : "Search";
    dom.refreshBtn.disabled = isLoading;
    dom.refreshBtn.classList.toggle("is-spinning", isLoading);

    for (const chip of dom.chipButtons) {
      chip.disabled = isLoading;
    }

    if (isLoading) {
      dom.loadingMessage.textContent = message;
      dom.loadingSection.classList.remove("hidden");
      dom.emptyState.classList.add("hidden");
      dom.weatherContent.classList.add("hidden");
      setStatusPill("loading", "Updating...");
    } else {
      dom.loadingSection.classList.add("hidden");
      if (state.hasRenderedData) {
        dom.weatherContent.classList.remove("hidden");
        dom.emptyState.classList.add("hidden");
      } else {
        dom.weatherContent.classList.add("hidden");
        dom.emptyState.classList.remove("hidden");
      }
    }
  }

  function showError(title, message, retryable = false) {
    dom.errorTitle.textContent = title;
    dom.errorMessage.textContent = message;
    dom.retryBtn.classList.toggle("hidden", !retryable);
    dom.errorBanner.classList.remove("hidden");
    setStatusPill("error", "Error");
  }

  function hideError() {
    dom.errorBanner.classList.add("hidden");
    dom.errorTitle.textContent = "";
    dom.errorMessage.textContent = "";
    dom.retryBtn.classList.add("hidden");
  }

  function updateActiveChip(cityName) {
    const normalized = String(cityName || "").trim().toLowerCase();
    for (const chip of dom.chipButtons) {
      const chipCity = (chip.dataset.city || "").trim().toLowerCase();
      chip.classList.toggle("is-active", Boolean(normalized) && chipCity === normalized);
    }
  }

  function updateClearButtonVisibility() {
    dom.clearInputBtn.classList.toggle("hidden", dom.cityInput.value.length === 0);
  }

  function applyTheme(weatherCode, isDay) {
    const meta = getWeatherMeta(weatherCode);
    const theme = isDay ? meta.themeDay : meta.themeNight;
    dom.body.setAttribute("data-theme", theme);
  }

  // ==========================================================================
  // Dynamic DOM Rendering (Strictly Safe — textContent + createElement)
  // ==========================================================================
  function renderCurrentWeather(city, weatherData) {
    const current = weatherData.current;
    const daily = weatherData.daily;

    const isDay = current.is_day !== 0;
    const meta = getWeatherMeta(current.weather_code);
    const todayMax = Array.isArray(daily.temperature_2m_max) ? daily.temperature_2m_max[0] : null;
    const todayMin = Array.isArray(daily.temperature_2m_min) ? daily.temperature_2m_min[0] : null;
    const todayPrecip = Array.isArray(daily.precipitation_probability_max)
      ? daily.precipitation_probability_max[0]
      : null;

    applyTheme(current.weather_code, isDay);

    // Selected City Header & Badge
    dom.cityName.textContent = city.name;
    dom.countryBadge.textContent = city.country || city.countryCode || "Global";
    dom.countryBadge.classList.toggle("hidden", !city.country && !city.countryCode);

    const subtitleParts = [];
    if (city.admin1 && city.admin1.toLowerCase() !== city.name.toLowerCase()) {
      subtitleParts.push(city.admin1);
    }
    if (city.country) {
      subtitleParts.push(city.country);
    }
    if (weatherData.timezone_abbreviation) {
      subtitleParts.push(`Timezone: ${weatherData.timezone_abbreviation}`);
    }
    dom.locationSubtitle.textContent = subtitleParts.join(" · ") || "Live weather observation";

    dom.selectedCityLabel.textContent = formatCityLocationString(city);
    updateActiveChip(city.name);

    // Hero Reading
    dom.currentIconContainer.replaceChildren(createWeatherIcon(meta.icon, isDay));
    dom.currentTemp.textContent = formatTemp(current.temperature_2m);
    dom.weatherCondition.textContent = meta.label;
    dom.feelsLikeInline.textContent = `${formatTemp(current.apparent_temperature)}°C`;
    dom.dayNightLabel.textContent = isDay ? "Daytime" : "Nighttime";

    // Metrics Tiles
    dom.maxTemp.textContent = `${formatTemp(todayMax)}°C`;
    dom.minTemp.textContent = `${formatTemp(todayMin)}°C`;
    dom.feelsLike.textContent = `${formatTemp(current.apparent_temperature)}°C`;
    dom.windSpeed.textContent = formatWind(current.wind_speed_10m);
    dom.humidity.textContent = formatPercent(current.relative_humidity_2m);
    dom.precipChance.textContent = formatPercent(todayPrecip);

    // Meta Bar
    dom.coordsLabel.textContent = formatCoords(city.latitude, city.longitude);
    dom.lastUpdated.textContent = `Last updated: ${formatTimestamp(new Date())}`;
  }

  function renderForecast(weatherData) {
    const daily = weatherData.daily;
    const daysCount = Math.min(5, daily.time.length);

    // Compute overall 5-day temperature spectrum for proportional range bars
    const mins = daily.temperature_2m_min.slice(0, daysCount).filter((v) => typeof v === "number");
    const maxs = daily.temperature_2m_max.slice(0, daysCount).filter((v) => typeof v === "number");
    const globalMin = mins.length ? Math.min(...mins) : 0;
    const globalMax = maxs.length ? Math.max(...maxs) : 1;
    const span = Math.max(1, globalMax - globalMin);

    const fragment = document.createDocumentFragment();

    for (let i = 0; i < daysCount; i += 1) {
      const isoDate = daily.time[i];
      const code = daily.weather_code[i];
      const dayMax = daily.temperature_2m_max[i];
      const dayMin = daily.temperature_2m_min[i];
      const meta = getWeatherMeta(code);

      const card = document.createElement("article");
      card.className = "forecast-card";
      if (i === 0) card.classList.add("is-today");
      card.setAttribute("role", "listitem");

      // Day & Date
      const dayWrap = document.createElement("div");
      dayWrap.className = "forecast-day-wrap";

      const dayEl = document.createElement("span");
      dayEl.className = "forecast-day";
      dayEl.textContent = formatForecastDay(isoDate, i);

      const dateEl = document.createElement("span");
      dateEl.className = "forecast-date";
      dateEl.textContent = formatForecastDate(isoDate);

      dayWrap.append(dayEl, dateEl);

      // Weather Icon
      const iconWrap = document.createElement("div");
      iconWrap.className = "forecast-icon";
      iconWrap.appendChild(createWeatherIcon(meta.icon, true));

      // Condition label (Desktop/Tablet)
      const conditionEl = document.createElement("p");
      conditionEl.className = "forecast-condition";
      conditionEl.textContent = meta.label;

      // Mobile compact label
      const mobileMeta = document.createElement("div");
      mobileMeta.className = "forecast-mobile-meta";
      const mobileCondition = document.createElement("span");
      mobileCondition.className = "forecast-condition-mobile";
      mobileCondition.textContent = meta.label;
      mobileMeta.appendChild(mobileCondition);

      // Visual temperature range bar
      const track = document.createElement("div");
      track.className = "forecast-range-track";
      track.setAttribute("aria-hidden", "true");

      const fill = document.createElement("div");
      fill.className = "forecast-range-fill";
      const leftPct = typeof dayMin === "number" ? ((dayMin - globalMin) / span) * 100 : 0;
      const rightPct = typeof dayMax === "number" ? ((globalMax - dayMax) / span) * 100 : 0;
      fill.style.left = `${Math.max(0, Math.min(86, leftPct)).toFixed(1)}%`;
      fill.style.right = `${Math.max(0, Math.min(86, rightPct)).toFixed(1)}%`;
      track.appendChild(fill);

      // High / Low temperatures
      const tempsWrap = document.createElement("div");
      tempsWrap.className = "forecast-temps";

      const maxEl = document.createElement("span");
      maxEl.className = "forecast-max";
      maxEl.textContent = `${formatTemp(dayMax)}°`;
      maxEl.setAttribute("aria-label", `Maximum ${formatTemp(dayMax)} degrees Celsius`);

      const minEl = document.createElement("span");
      minEl.className = "forecast-min";
      minEl.textContent = `${formatTemp(dayMin)}°`;
      minEl.setAttribute("aria-label", `Minimum ${formatTemp(dayMin)} degrees Celsius`);

      tempsWrap.append(maxEl, minEl);

      card.append(dayWrap, iconWrap, conditionEl, mobileMeta, track, tempsWrap);
      fragment.appendChild(card);
    }

    dom.forecastGrid.replaceChildren(fragment);
  }

  // ==========================================================================
  // Main Orchestration Workflows
  // ==========================================================================
  async function loadWeatherForCityObject(city, { saveToStorage = true, syncInput = true } = {}) {
    if (state.isLoading) return;

    hideError();
    state.lastAttemptedQuery = city.name;
    setLoading(true, `Loading live weather for ${city.name}...`);

    try {
      const weatherData = await getWeather(city.latitude, city.longitude);
      state.currentCity = city;
      state.hasRenderedData = true;

      renderCurrentWeather(city, weatherData);
      renderForecast(weatherData);

      if (syncInput) {
        dom.cityInput.value = city.name;
        updateClearButtonVisibility();
      }
      if (saveToStorage) {
        saveLastCity(city);
      }

      setStatusPill("live", "Live API");
    } catch (error) {
      if (error instanceof WeatherAppError) {
        showError(error.title, error.message, error.retryable);
      } else {
        showError(
          "Something went wrong",
          "An unexpected error occurred while loading weather data. Please try again.",
          true
        );
      }
      console.error("[SkyPulse] Weather load failed:", error);
    } finally {
      setLoading(false);
    }
  }

  async function searchCityWeather(rawQuery) {
    if (state.isLoading) return;

    const query = String(rawQuery || "").trim();
    if (!query) {
      showError(
        "Please enter a city name",
        "Type a city name such as Chennai, Coimbatore, Mumbai, or London to check the weather.",
        false
      );
      dom.cityInput.focus();
      return;
    }

    hideError();
    state.lastAttemptedQuery = query;
    setLoading(true, `Searching for "${query}"...`);

    try {
      const city = await findCity(query);
      dom.loadingMessage.textContent = `Fetching live weather for ${city.name}...`;
      const weatherData = await getWeather(city.latitude, city.longitude);

      state.currentCity = city;
      state.hasRenderedData = true;

      renderCurrentWeather(city, weatherData);
      renderForecast(weatherData);

      dom.cityInput.value = city.name;
      updateClearButtonVisibility();
      saveLastCity(city);
      setStatusPill("live", "Live API");
    } catch (error) {
      if (error instanceof WeatherAppError) {
        showError(error.title, error.message, error.retryable);
      } else {
        showError(
          "Unable to fetch weather",
          "An unexpected error occurred. Please check your connection and try again.",
          true
        );
      }
      console.error("[SkyPulse] Search failed:", error);
    } finally {
      setLoading(false);
    }
  }

  // ==========================================================================
  // Event Listeners
  // ==========================================================================
  function bindEvents() {
    dom.form.addEventListener("submit", (event) => {
      event.preventDefault();
      searchCityWeather(dom.cityInput.value);
    });

    dom.cityInput.addEventListener("input", () => {
      updateClearButtonVisibility();
    });

    dom.clearInputBtn.addEventListener("click", () => {
      dom.cityInput.value = "";
      updateClearButtonVisibility();
      dom.cityInput.focus();
    });

    dom.chipButtons.forEach((chip) => {
      chip.addEventListener("click", () => {
        const city = chip.dataset.city;
        if (!city || state.isLoading) return;
        dom.cityInput.value = city;
        updateClearButtonVisibility();
        searchCityWeather(city);
      });
    });

    dom.refreshBtn.addEventListener("click", () => {
      if (state.isLoading) return;
      if (state.currentCity) {
        loadWeatherForCityObject(state.currentCity, { saveToStorage: false, syncInput: false });
      } else if (state.lastAttemptedQuery) {
        searchCityWeather(state.lastAttemptedQuery);
      }
    });

    dom.retryBtn.addEventListener("click", () => {
      if (state.isLoading) return;
      if (state.lastAttemptedQuery) {
        searchCityWeather(state.lastAttemptedQuery);
      } else if (state.currentCity) {
        loadWeatherForCityObject(state.currentCity, { saveToStorage: false, syncInput: false });
      }
    });

    dom.dismissErrorBtn.addEventListener("click", () => {
      hideError();
      if (state.hasRenderedData) {
        setStatusPill("live", "Live API");
      }
    });
  }

  // ==========================================================================
  // Initialization — Restore Last Searched City from localStorage
  // ==========================================================================
  function init() {
    bindEvents();
    updateClearButtonVisibility();

    const savedCity = loadLastCity();
    if (savedCity) {
      dom.cityInput.value = savedCity.name;
      dom.selectedCityLabel.textContent = formatCityLocationString(savedCity);
      updateClearButtonVisibility();
      loadWeatherForCityObject(savedCity, { saveToStorage: false, syncInput: true });
    } else {
      // Load a live default city on first visit so the dashboard starts populated
      searchCityWeather(DEFAULT_CITY);
    }
  }

  // Expose required API helpers for direct console verification
  window.findCity = findCity;
  window.getWeather = getWeather;

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();

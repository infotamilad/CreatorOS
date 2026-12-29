"use strict";

// SETTINGS AND CONSTANTS

const VIDEO_STATUSES = ["Planning", "Editing", "Ready", "Published"];
const IDEA_STATUSES = ["New", "Researching", "Ready to make", "Used"];
const DEFAULT_CATEGORIES = ["Tutorial", "Story", "Trend", "Challenge", "Facts", "Behind the scenes"];
const METRICS = ["views", "subscribers", "likes", "comments"];
const METRIC_LABELS = { views: "Views", subscribers: "Subscribers", likes: "Likes", comments: "Comments" };
const DEFAULT_SETTINGS = { viewsGoal: 0, subscribersGoal: 0, monthlyGoal: 0, wordsPerMinute: 150 };

const STORAGE_KEYS = {
    videos: "creatorVideos",
    ideas: "creatorIdeas",
    scripts: "creatorScripts",
    settings: "creatorSettings"
};
const VERSION_KEY = "creatorDataVersion";
const LEGACY_BACKUP_KEY = "creatorLegacyBackup";

const PAGES = {
    dashboard: ["Dashboard", "Welcome back. Here's your content overview."],
    videos: ["My Videos", "Keep every video, its stage and its numbers in one place."],
    ideas: ["Ideas", "Save topics now and turn the best ones into videos."],
    scripts: ["Script Writer", "Write your hook, narration and ending. Drafts save as you type."],
    calendar: ["Content Calendar", "See what's scheduled and move it when plans change."],
    settings: ["Settings", "Set your goals and back up your work."]
};

let state = { videos: [], ideas: [], scripts: [], settings: { ...DEFAULT_SETTINGS } };

let currentView = "dashboard";
let currentScriptVideoId = null;
let calendarMonth = startOfMonth(new Date());
let selectedDate = toDateKey(new Date());

let editingVideoId = null;
let editingIdeaId = null;
let sourceIdeaId = null;
let pendingThumbnail = "";
let pendingRestore = null;
let scriptSaveTimer = null;
let toastTimer = null;
let toastUndo = null;


// SMALL HELPERS

const $ = id => document.getElementById(id);

function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[character]);
}

function newId() {
    return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
}

function toCount(value) {
    const number = Math.floor(Number(value));
    return Number.isFinite(number) && number > 0 ? number : 0;
}

function toText(value) {
    return typeof value === "string" ? value : "";
}

function plural(count, word) {
    return `${count.toLocaleString()} ${word}${count === 1 ? "" : "s"}`;
}

function shortNumber(value) {
    return new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(value);
}

function sumOf(items, key) {
    return items.reduce((sum, item) => sum + item[key], 0);
}

function findVideo(id) {
    return state.videos.find(video => video.id === id);
}

function findIdea(id) {
    return state.ideas.find(idea => idea.id === id);
}

function fillSelect(select, options) {
    select.innerHTML = options
        .map(([value, label]) => `<option value="${escapeHTML(value)}">${escapeHTML(label)}</option>`)
        .join("");
}


// DATES (stored as YYYY-MM-DD in the user's own time zone)

function toDateKey(date) {
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${date.getFullYear()}-${month}-${day}`;
}

function fromDateKey(key) {
    const [year, month, day] = key.split("-").map(Number);
    return new Date(year, month - 1, day, 12);
}

function isDateKey(value) {
    return /^[1-9]\d{3}-\d{2}-\d{2}$/.test(value) && toDateKey(fromDateKey(value)) === value;
}

function startOfMonth(date) {
    return new Date(date.getFullYear(), date.getMonth(), 1, 12);
}

function addDays(date, days) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, 12);
}

function formatDate(key, options = { month: "short", day: "numeric", year: "numeric" }) {
    return fromDateKey(key).toLocaleDateString(undefined, options);
}

function formatUpdated(value) {
    // Older videos stored a ready-made date such as "12/29/2026"
    if (!value) return "Not recorded";
    return isDateKey(value.slice(0, 10)) ? new Date(value).toLocaleDateString() : value;
}


// YOUTUBE LINKS

function getYouTubeId(link) {
    let url;

    try {
        url = new URL(/^https?:\/\//i.test(link) ? link : "https://" + link);
    } catch {
        return "";
    }

    const host = url.hostname.replace(/^(www|m|music)\./, "");
    const parts = url.pathname.split("/").filter(Boolean);
    let id = "";

    if (host === "youtu.be") {
        id = parts[0];
    } else if (host === "youtube.com") {
        id = parts[0] === "watch" ? url.searchParams.get("v")
            : ["shorts", "embed", "live"].includes(parts[0]) ? parts[1] : "";
    }

    return /^[\w-]{11}$/.test(id || "") ? id : "";
}

function thumbnailSource(video) {
    if (video.thumbnail) return video.thumbnail;
    const id = getYouTubeId(video.url);
    return id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : "";
}

function thumbnailHTML(video) {
    const source = thumbnailSource(video);
    return `<div class="thumbnail">${source
        ? `<img src="${escapeHTML(source)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}</div>`;
}


// LOADING, UPGRADING AND SAVING DATA

// Every record passes through these, so data from the first version of
// CreatorOS and from backup files always ends up in the current shape.

function cleanId(value) {
    return typeof value === "string" && /^[\w-]{1,64}$/.test(value) ? value : newId();
}

function cleanVideo(raw) {
    const video = {
        id: cleanId(raw.id),
        title: toText(raw.title) || "Untitled video",
        status: VIDEO_STATUSES.includes(raw.status) ? raw.status : "Planning",
        publishDate: isDateKey(toText(raw.publishDate)) ? raw.publishDate : "",
        url: getYouTubeId(toText(raw.url)) ? raw.url : "",
        thumbnail: /^data:image\/(jpeg|png|webp);base64,[\w+/=]+$/.test(toText(raw.thumbnail)) ? raw.thumbnail : "",
        notes: toText(raw.notes),
        updatedAt: toText(raw.updatedAt),
        history: []
    };

    METRICS.forEach(metric => video[metric] = toCount(raw[metric]));

    if (Array.isArray(raw.history)) {
        video.history = raw.history
            .filter(entry => entry && isDateKey(toText(entry.date)))
            .map(entry => {
                const clean = { date: entry.date };
                METRICS.forEach(metric => clean[metric] = toCount(entry[metric]));
                return clean;
            })
            .sort((a, b) => a.date.localeCompare(b.date));
    }

    recordMetrics(video);
    return video;
}

function cleanIdea(raw) {
    // The first version saved each idea as plain text
    const source = typeof raw === "string" ? { title: raw } : raw;

    return {
        id: cleanId(source.id),
        title: toText(source.title) || "Untitled idea",
        category: toText(source.category).trim(),
        status: IDEA_STATUSES.includes(source.status) ? source.status : "New",
        notes: toText(source.notes),
        videoId: toText(source.videoId)
    };
}

function cleanScript(raw) {
    return {
        videoId: toText(raw.videoId),
        hook: toText(raw.hook),
        narration: toText(raw.narration),
        ending: toText(raw.ending)
    };
}

function cleanSettings(raw) {
    const settings = { ...DEFAULT_SETTINGS };

    if (raw && typeof raw === "object") {
        ["viewsGoal", "subscribersGoal", "monthlyGoal"].forEach(key => settings[key] = toCount(raw[key]));
        const speed = toCount(raw.wordsPerMinute);
        if (speed >= 60 && speed <= 400) settings.wordsPerMinute = speed;
    }

    return settings;
}

function cleanList(list, clean) {
    if (!Array.isArray(list)) return [];
    const seen = new Set();

    return list.filter(item => typeof item === "string" || (item && typeof item === "object")).map(item => {
        const record = clean(item);
        if (record.id && seen.has(record.id)) record.id = newId();
        seen.add(record.id);
        return record;
    });
}

function cleanState(raw) {
    const videos = cleanList(raw.videos, cleanVideo);
    const videoIds = new Set(videos.map(video => video.id));

    return {
        videos,
        ideas: cleanList(raw.ideas, cleanIdea),
        scripts: cleanList(raw.scripts, cleanScript).filter(script => videoIds.delete(script.videoId)),
        settings: cleanSettings(raw.settings)
    };
}

function loadData() {
    const raw = {};
    let damaged = false;

    Object.entries(STORAGE_KEYS).forEach(([name, key]) => {
        const text = localStorage.getItem(key);
        if (!text) return;

        try {
            raw[name] = JSON.parse(text);
        } catch {
            // Keep an untouched copy instead of overwriting it on the next save
            localStorage.setItem(key + "Damaged", text);
            damaged = true;
        }
    });

    state = cleanState(raw);

    if (!localStorage.getItem(VERSION_KEY)) {
        if (raw.videos || raw.ideas) {
            localStorage.setItem(LEGACY_BACKUP_KEY, JSON.stringify({ videos: raw.videos, ideas: raw.ideas }));
        }
        if (saveData()) localStorage.setItem(VERSION_KEY, "2");
    }

    if (damaged) showToast("Some saved data couldn't be read. A copy was kept in this browser.");
}

function saveData(...names) {
    try {
        (names.length ? names : Object.keys(STORAGE_KEYS)).forEach(name => {
            localStorage.setItem(STORAGE_KEYS[name], JSON.stringify(state[name]));
        });
        return true;
    } catch {
        showToast("Couldn't save. This browser's storage may be full. Download a backup from Settings, then remove some thumbnails.");
        return false;
    }
}

// Keeps one snapshot of the numbers per day, which the trend chart reads
function recordMetrics(video) {
    const last = video.history[video.history.length - 1];
    const changed = METRICS.some(metric => video[metric] !== (last ? last[metric] : 0));
    if (!changed) return;

    const today = toDateKey(new Date());
    const snapshot = { date: today };
    METRICS.forEach(metric => snapshot[metric] = video[metric]);

    video.history = video.history.filter(entry => entry.date < today);
    video.history.push(snapshot);
}

function touchVideo(video) {
    video.updatedAt = new Date().toISOString();
}


// MESSAGES AT THE BOTTOM OF THE SCREEN

function showToast(message, undo = null) {
    const toast = $("toast");
    toastUndo = undo;
    toast.innerHTML = `<span>${escapeHTML(message)}</span>`
        + (undo ? '<button class="text-button" data-action="undo">Undo</button>' : "");
    toast.hidden = false;

    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.hidden = true, undo ? 8000 : 5000);
}


// PAGES

function openPageFromAddress() {
    flushScript();

    const [view, id] = location.hash.slice(1).split("/");
    const changed = view !== currentView;

    currentView = Object.hasOwn(PAGES, view) ? view : "dashboard";
    if (currentView === "scripts") currentScriptVideoId = id || currentScriptVideoId;

    document.querySelectorAll(".view").forEach(section => {
        section.hidden = section.id !== "view-" + currentView;
    });

    document.querySelectorAll(".sidebar nav a").forEach(link => {
        const active = link.dataset.view === currentView;
        link.classList.toggle("active", active);
        if (active) link.setAttribute("aria-current", "page");
        else link.removeAttribute("aria-current");
    });

    $("pageTitle").textContent = PAGES[currentView][0];
    $("pageSubtitle").textContent = PAGES[currentView][1];
    document.title = `${PAGES[currentView][0]} | CreatorOS`;
    if (changed) window.scrollTo(0, 0);

    render();
}

function render() {
    // Lists are rebuilt from scratch, so put keyboard focus back afterwards
    const focused = document.activeElement;
    const { action, id } = focused ? focused.dataset : {};

    ({
        dashboard: renderDashboard,
        videos: renderVideos,
        ideas: renderIdeas,
        scripts: renderScripts,
        calendar: renderCalendar,
        settings: renderSettings
    })[currentView]();

    if (action && !focused.isConnected) {
        const match = [...$("view-" + currentView).querySelectorAll(`[data-action="${action}"]`)]
            .find(element => element.dataset.id === id);
        if (match) match.focus();
    }
}


// DASHBOARD

function renderDashboard() {
    const { videos, ideas, settings } = state;
    const published = videos.filter(video => video.status === "Published");
    const totalViews = sumOf(videos, "views");
    const totalSubscribers = sumOf(videos, "subscribers");
    const openIdeas = ideas.filter(idea => idea.status !== "Used").length;

    $("totalVideos").textContent = videos.length.toLocaleString();
    $("totalViews").textContent = totalViews.toLocaleString();
    $("totalSubscribers").textContent = totalSubscribers.toLocaleString();
    $("totalIdeas").textContent = ideas.length.toLocaleString();

    $("totalVideosNote").textContent = `${published.length.toLocaleString()} published`;
    $("totalViewsNote").textContent = published.length
        ? `${Math.round(sumOf(published, "views") / published.length).toLocaleString()} average per published video` : "";
    $("totalSubscribersNote").textContent = totalViews
        ? `${(totalSubscribers / totalViews * 1000).toFixed(1)} per 1,000 views` : "";
    $("totalIdeasNote").textContent = `${openIdeas.toLocaleString()} not used yet`;

    renderUpNext();
    renderGoals(totalViews, totalSubscribers, published, settings);
    renderCharts();
}

function isPastDue(video) {
    return video.publishDate && video.status !== "Published" && video.publishDate < toDateKey(new Date());
}

function renderUpNext() {
    const upcoming = state.videos
        .filter(video => video.publishDate && video.status !== "Published")
        .sort((a, b) => a.publishDate.localeCompare(b.publishDate))
        .slice(0, 5);

    $("upNextList").innerHTML = upcoming.length ? upcoming.map(video => `
        <button class="row-button" data-action="edit-video" data-id="${video.id}">
            <span class="row-title">${escapeHTML(video.title)}</span>
            <span class="muted">${escapeHTML(video.status)}</span>
            <span class="${isPastDue(video) ? "warning" : "muted"}">${isPastDue(video) ? "Past due, " : ""}${formatDate(video.publishDate, { month: "short", day: "numeric" })}</span>
        </button>
    `).join("") : '<p class="empty-message">Nothing scheduled. Give a video a publish date and it will show up here.</p>';
}

function renderGoals(totalViews, totalSubscribers, published, settings) {
    const thisMonth = toDateKey(new Date()).slice(0, 7);
    const goals = [
        ["Total views", totalViews, settings.viewsGoal],
        ["Subscribers gained", totalSubscribers, settings.subscribersGoal],
        ["Published this month", published.filter(video => video.publishDate.startsWith(thisMonth)).length, settings.monthlyGoal]
    ].filter(goal => goal[2] > 0);

    $("goalList").innerHTML = goals.length ? goals.map(([label, value, goal]) => {
        const percent = Math.min(100, Math.floor(value / goal * 100));
        return `
            <div class="goal">
                <div class="goal-label">
                    <span>${label}</span>
                    <span class="muted">${value.toLocaleString()} of ${goal.toLocaleString()} (${percent}%)</span>
                </div>
                <div class="meter" role="progressbar" aria-label="${label}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}">
                    <div style="width:${percent}%"></div>
                </div>
            </div>`;
    }).join("") : '<p class="empty-message">No goals yet. <a href="#settings">Set your first goal</a> to track progress here.</p>';
}


// CHARTS

function renderCharts() {
    const metric = $("chartMetric").value;
    const label = METRIC_LABELS[metric];

    $("trendTitle").textContent = `Total ${label.toLowerCase()} over time`;
    $("topTitle").textContent = `Top videos by ${label.toLowerCase()}`;
    hideTooltip();

    drawTrend(getTrend(metric), label);

    const top = state.videos.filter(video => video[metric] > 0)
        .sort((a, b) => b[metric] - a[metric])
        .slice(0, 5)
        .map(video => [video.title, video[metric]]);
    $("topChart").innerHTML = top.length ? barRows(top)
        : `<p class="empty-message">No ${label.toLowerCase()} recorded yet. Edit a video to add its numbers.</p>`;

    $("stageChart").innerHTML = state.videos.length
        ? barRows(VIDEO_STATUSES.map(status => [status, state.videos.filter(video => video.status === status).length]))
        : '<p class="empty-message">Add a video to see your pipeline.</p>';

    drawWeekly();
}

// Channel total on each day that any video's numbers were updated
function getTrend(metric) {
    const dates = [...new Set(state.videos.flatMap(video => video.history.map(entry => entry.date)))].sort();

    return dates.map(date => ({
        date,
        value: state.videos.reduce((sum, video) => {
            const entry = video.history.filter(item => item.date <= date).pop();
            return sum + (entry ? entry[metric] : 0);
        }, 0)
    }));
}

function barRows(rows) {
    const max = Math.max(1, ...rows.map(row => row[1]));

    return `<div class="bar-rows">${rows.map(([label, value]) => `
        <div class="bar-row" title="${escapeHTML(label)}: ${value.toLocaleString()}">
            <span class="bar-label">${escapeHTML(label)}</span>
            <span class="bar-track"><span style="width:${value / max * 100}%"></span></span>
            <span class="bar-value">${value.toLocaleString()}</span>
        </div>`).join("")}</div>`;
}

// A round number at or above the largest value, so gridlines read cleanly
function niceMax(value) {
    if (value <= 4) return 4;
    const power = 10 ** Math.floor(Math.log10(value));
    return [1, 2, 4, 6, 8, 10].map(step => step * power).find(step => step >= value);
}

function chartFrame(container, max) {
    const width = Math.max(240, container.clientWidth);
    const box = { width, height: 220, left: 46, right: width - 14, top: 14, bottom: 190 };
    box.y = value => box.bottom - value / max * (box.bottom - box.top);
    box.grid = [0, max / 2, max].map(value => `
        <line class="grid-line" x1="${box.left}" x2="${box.right}" y1="${box.y(value)}" y2="${box.y(value)}"/>
        <text x="${box.left - 8}" y="${box.y(value) + 4}" text-anchor="end">${shortNumber(value)}</text>`).join("");
    return box;
}

function dataTable(heading, label, rows) {
    return `<details><summary>Show as table</summary><table>
        <thead><tr><th>${heading}</th><th>${label}</th></tr></thead>
        <tbody>${rows.map(([name, value]) => `<tr><td>${name}</td><td>${value.toLocaleString()}</td></tr>`).join("")}</tbody>
    </table></details>`;
}

function drawTrend(points, label) {
    const container = $("trendChart");

    if (points.length < 2) {
        container.innerHTML = `<p class="empty-message">${points.length
            ? "First numbers saved. Update them on another day and your trend line will start here."
            : "Add numbers to a video to start tracking. CreatorOS saves a snapshot each day you update them."}</p>`;
        return;
    }

    const max = niceMax(Math.max(...points.map(point => point.value)));
    const box = chartFrame(container, max);
    const times = points.map(point => fromDateKey(point.date).getTime());
    const span = times[times.length - 1] - times[0];
    const places = points.map((point, index) => ({
        x: box.left + 6 + (times[index] - times[0]) / span * (box.right - box.left - 12),
        y: box.y(point.value),
        text: `${formatDate(point.date)}: ${point.value.toLocaleString()} ${label.toLowerCase()}`
    }));
    const last = places[places.length - 1];
    const shortDate = { month: "short", day: "numeric" };

    container.innerHTML = `
        <svg width="${box.width}" height="${box.height}" role="img" aria-label="${label} over time, from ${points[0].value.toLocaleString()} to ${points[points.length - 1].value.toLocaleString()}">
            ${box.grid}
            <polyline class="trend-line" points="${places.map(place => `${place.x},${place.y}`).join(" ")}"/>
            <line class="crosshair" y1="${box.top}" y2="${box.bottom}" visibility="hidden"/>
            <circle class="trend-dot" r="5" cx="${last.x}" cy="${last.y}"/>
            <text x="${box.left}" y="212">${formatDate(points[0].date, shortDate)}</text>
            <text x="${box.right}" y="212" text-anchor="end">${formatDate(points[points.length - 1].date, shortDate)}</text>
        </svg>
        ${dataTable("Date", label, points.map(point => [formatDate(point.date), point.value]))}`;

    const svg = container.querySelector("svg");
    const crosshair = svg.querySelector(".crosshair");
    const dot = svg.querySelector(".trend-dot");

    const moveTo = place => {
        dot.setAttribute("cx", place.x);
        dot.setAttribute("cy", place.y);
        crosshair.setAttribute("x1", place.x);
        crosshair.setAttribute("x2", place.x);
    };

    svg.addEventListener("pointermove", event => {
        const x = event.clientX - svg.getBoundingClientRect().left;
        const nearest = places.reduce((best, place) => Math.abs(place.x - x) < Math.abs(best.x - x) ? place : best);
        moveTo(nearest);
        crosshair.setAttribute("visibility", "visible");
        showTooltip(nearest.text, event);
    });
    svg.addEventListener("pointerleave", () => {
        moveTo(last);
        crosshair.setAttribute("visibility", "hidden");
        hideTooltip();
    });
}

function drawWeekly() {
    const container = $("weeklyChart");
    const today = new Date();
    const thisSunday = addDays(today, -today.getDay());
    const published = state.videos.filter(video => video.status === "Published" && video.publishDate);

    const weeks = Array.from({ length: 8 }, (_, index) => {
        const start = addDays(thisSunday, (index - 7) * 7);
        const from = toDateKey(start);
        const to = toDateKey(addDays(start, 6));
        return { from, count: published.filter(video => video.publishDate >= from && video.publishDate <= to).length };
    });

    if (!weeks.some(week => week.count)) {
        container.innerHTML = '<p class="empty-message">Nothing published in the last 8 weeks. Mark a video as Published and give it a date to see it here.</p>';
        return;
    }

    const box = chartFrame(container, niceMax(Math.max(...weeks.map(week => week.count))));
    const slot = (box.right - box.left) / weeks.length;
    const barWidth = Math.min(24, slot - 8);

    container.innerHTML = `
        <svg width="${box.width}" height="${box.height}" role="img" aria-label="Videos published per week for the last 8 weeks">
            ${box.grid}
            ${weeks.map((week, index) => {
                const x = box.left + slot * index + (slot - barWidth) / 2;
                const y = box.y(week.count);
                const text = `Week of ${formatDate(week.from)}: ${plural(week.count, "video")}`;
                return `
                    ${week.count ? `<path class="column" d="M${x},${box.bottom}V${y + 4}q0,-4 4,-4h${barWidth - 8}q4,0 4,4V${box.bottom}z"/>` : ""}
                    ${index % 2 ? `<text x="${x + barWidth / 2}" y="212" text-anchor="middle">${formatDate(week.from, { month: "short", day: "numeric" })}</text>` : ""}
                    <rect class="hit-area" data-tip="${escapeHTML(text)}" x="${box.left + slot * index}" y="${box.top}" width="${slot}" height="${box.bottom - box.top}"/>`;
            }).join("")}
        </svg>
        ${dataTable("Week of", "Videos", weeks.map(week => [formatDate(week.from), week.count]))}`;
}

function showTooltip(text, event) {
    const tooltip = $("chartTooltip");
    tooltip.textContent = text;
    tooltip.hidden = false;
    const left = Math.min(event.clientX + 14, window.innerWidth - tooltip.offsetWidth - 8);
    tooltip.style.left = Math.max(8, left) + "px";
    tooltip.style.top = Math.max(8, event.clientY - tooltip.offsetHeight - 12) + "px";
}

function hideTooltip() {
    $("chartTooltip").hidden = true;
}


// MY VIDEOS

function engagement(video) {
    return video.views ? (video.likes + video.comments) / video.views : 0;
}

const VIDEO_SORTS = {
    updated: (a, b) => updatedTime(b) - updatedTime(a),
    newest: (a, b) => b.publishDate.localeCompare(a.publishDate),
    // Videos without a date go last
    oldest: (a, b) => (a.publishDate || "9999").localeCompare(b.publishDate || "9999"),
    views: (a, b) => b.views - a.views,
    subscribers: (a, b) => b.subscribers - a.subscribers,
    engagement: (a, b) => engagement(b) - engagement(a),
    title: (a, b) => a.title.localeCompare(b.title)
};

function updatedTime(video) {
    return Date.parse(video.updatedAt) || 0;
}

function renderVideos() {
    const search = $("videoSearch").value.trim().toLowerCase();
    const status = $("videoStatusFilter").value;
    const videos = state.videos
        .filter(video => (!status || video.status === status)
            && (video.title + " " + video.notes).toLowerCase().includes(search))
        .sort(VIDEO_SORTS[$("videoSort").value]);

    $("videoCount").textContent = state.videos.length
        ? `Showing ${videos.length.toLocaleString()} of ${plural(state.videos.length, "video")}` : "";

    if (!videos.length) {
        $("videoList").innerHTML = `<p class="empty-message panel">${state.videos.length
            ? "No videos match your search and filters."
            : "No videos added yet. Add your first video to get started."}</p>`;
        return;
    }

    $("videoList").innerHTML = videos.map(video => {
        const title = escapeHTML(video.title);
        const youTubeId = getYouTubeId(video.url);

        return `
        <article class="video-card">
            ${thumbnailHTML(video)}
            <div class="video-info">
                <h3>${title}</h3>
                <p class="${isPastDue(video) ? "warning" : "muted"}">${video.publishDate
                    ? `${isPastDue(video) ? "Past due, " : ""}${formatDate(video.publishDate)}` : "No publish date"}</p>
                <p class="muted">Last updated: ${escapeHTML(formatUpdated(video.updatedAt))}</p>
                <select class="status-select" data-action="change-status" data-id="${video.id}" aria-label="Status of ${title}">
                    ${VIDEO_STATUSES.map(option => `<option ${option === video.status ? "selected" : ""}>${option}</option>`).join("")}
                </select>
            </div>
            <dl class="video-stats">
                ${METRICS.map(metric => `<div><dt>${METRIC_LABELS[metric]}</dt><dd>${video[metric].toLocaleString()}</dd></div>`).join("")}
                <div><dt>Engagement</dt><dd>${video.views ? (engagement(video) * 100).toFixed(1) + "%" : "None yet"}</dd></div>
            </dl>
            <div class="card-actions">
                ${youTubeId ? `<a class="button secondary-button small-button" href="https://www.youtube.com/watch?v=${youTubeId}" target="_blank" rel="noopener noreferrer">Watch</a>` : ""}
                <a class="button secondary-button small-button" href="#scripts/${video.id}">Script</a>
                <button class="secondary-button small-button" data-action="edit-video" data-id="${video.id}" aria-label="Edit ${title}">Edit</button>
                <button class="delete-button small-button" data-action="delete-video" data-id="${video.id}" aria-label="Delete ${title}">Delete</button>
            </div>
        </article>`;
    }).join("");
}

function openVideoEditor(video, defaults = {}) {
    const values = video || { title: "", status: "Planning", publishDate: "", url: "", notes: "", thumbnail: "", ...defaults };

    editingVideoId = video ? video.id : null;
    sourceIdeaId = defaults.ideaId || null;
    pendingThumbnail = values.thumbnail;

    $("videoForm").reset();
    $("videoModalTitle").textContent = video ? "Edit Video" : "Add New Video";
    $("saveVideoButton").textContent = video ? "Save Changes" : "Save Video";
    $("videoTitle").value = values.title;
    $("videoStatus").value = values.status;
    $("videoPublishDate").value = values.publishDate;
    $("videoUrl").value = values.url;
    $("videoNotes").value = values.notes;
    $("videoViews").value = values.views || 0;
    $("videoSubscribers").value = values.subscribers || 0;
    $("videoLikes").value = values.likes || 0;
    $("videoComments").value = values.comments || 0;
    $("videoUrlError").textContent = "";

    updateThumbnailPreview();
    $("videoModal").showModal();
}

function updateThumbnailPreview() {
    $("thumbnailPreview").outerHTML = thumbnailHTML({ thumbnail: pendingThumbnail, url: $("videoUrl").value.trim() })
        .replace("<div", '<div id="thumbnailPreview"');
    $("removeThumbnail").hidden = !pendingThumbnail;
}

function saveVideoFromForm(event) {
    event.preventDefault();

    const title = $("videoTitle").value.trim();
    const url = $("videoUrl").value.trim();

    if (!title) {
        $("videoTitle").value = "";
        $("videoTitle").reportValidity();
        return;
    }

    if (url && !getYouTubeId(url)) {
        $("videoUrlError").textContent = "That doesn't look like a link to a YouTube video. Copy it from the video's Share button.";
        $("videoUrl").focus();
        return;
    }

    let video = findVideo(editingVideoId);
    const isNew = !video;

    if (isNew) {
        video = { id: newId(), history: [] };
        state.videos.push(video);
    }

    Object.assign(video, {
        title,
        url,
        status: $("videoStatus").value,
        publishDate: $("videoPublishDate").value,
        thumbnail: pendingThumbnail,
        notes: $("videoNotes").value.trim(),
        views: toCount($("videoViews").value),
        subscribers: toCount($("videoSubscribers").value),
        likes: toCount($("videoLikes").value),
        comments: toCount($("videoComments").value)
    });
    touchVideo(video);
    recordMetrics(video);

    const idea = findIdea(sourceIdeaId);
    if (isNew && idea) {
        idea.status = "Used";
        idea.videoId = video.id;
    }

    const saved = saveData("videos", "ideas");
    $("videoModal").close();
    if (currentView === "scripts" && isNew) location.hash = "scripts/" + video.id;
    else render();
    if (saved) showToast(isNew ? "Video added." : "Changes saved.");
}

function deleteVideo(id) {
    flushScript();

    const index = state.videos.findIndex(video => video.id === id);
    if (index < 0) return;

    const [video] = state.videos.splice(index, 1);
    const script = state.scripts.find(item => item.videoId === id);
    state.scripts = state.scripts.filter(item => item !== script);

    saveData("videos", "scripts");
    render();
    showToast(script ? "Video and its script deleted." : "Video deleted.", () => {
        state.videos.splice(index, 0, video);
        if (script) state.scripts.push(script);
        saveData("videos", "scripts");
    });
}

// Shrinks a chosen picture so it fits comfortably in browser storage
async function readThumbnail(file) {
    const image = await createImageBitmap(file);
    const scale = Math.min(1, 480 / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.8);
}


// IDEAS

function getCategories() {
    return [...new Set(state.ideas.map(idea => idea.category).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

function renderIdeas() {
    const filter = $("ideaCategoryFilter");
    const chosen = filter.value;
    const categories = getCategories();

    fillSelect(filter, [["", "All categories"], ...categories.map(category => [category, category])]);
    filter.value = categories.includes(chosen) ? chosen : "";

    const search = $("ideaSearch").value.trim().toLowerCase();
    const status = $("ideaStatusFilter").value;
    const ideas = state.ideas.filter(idea => (!status || idea.status === status)
        && (!filter.value || idea.category === filter.value)
        && `${idea.title} ${idea.notes} ${idea.category}`.toLowerCase().includes(search));

    $("ideaCount").textContent = state.ideas.length
        ? `Showing ${ideas.length.toLocaleString()} of ${plural(state.ideas.length, "idea")}` : "";

    if (!ideas.length) {
        $("ideaList").innerHTML = `<p class="empty-message panel">${state.ideas.length
            ? "No ideas match your search and filters."
            : "Your saved ideas will appear here."}</p>`;
        return;
    }

    $("ideaList").innerHTML = ideas.map(idea => {
        const title = escapeHTML(idea.title);

        return `
        <article class="idea-card">
            ${idea.category ? `<span class="tag">${escapeHTML(idea.category)}</span>` : ""}
            <h3>${title}</h3>
            ${idea.notes ? `<p class="muted idea-notes">${escapeHTML(idea.notes)}</p>` : ""}
            <select class="status-select" data-action="change-idea-status" data-id="${idea.id}" aria-label="Status of ${title}">
                ${IDEA_STATUSES.map(option => `<option ${option === idea.status ? "selected" : ""}>${option}</option>`).join("")}
            </select>
            <div class="card-actions">
                ${findVideo(idea.videoId)
                    ? `<button class="secondary-button small-button" data-action="edit-video" data-id="${idea.videoId}">Open Video</button>`
                    : `<button class="small-button" data-action="idea-to-video" data-id="${idea.id}">Turn Into Video</button>`}
                <button class="secondary-button small-button" data-action="edit-idea" data-id="${idea.id}" aria-label="Edit ${title}">Edit</button>
                <button class="delete-button small-button" data-action="delete-idea" data-id="${idea.id}" aria-label="Delete ${title}">Delete</button>
            </div>
        </article>`;
    }).join("");
}

function openIdeaEditor(idea) {
    editingIdeaId = idea ? idea.id : null;

    $("ideaForm").reset();
    $("ideaModalTitle").textContent = idea ? "Edit Idea" : "Add New Idea";
    $("saveIdeaButton").textContent = idea ? "Save Changes" : "Save Idea";
    fillSelect($("categoryOptions"), [...new Set([...getCategories(), ...DEFAULT_CATEGORIES])].map(name => [name, name]));

    $("ideaTitle").value = idea ? idea.title : "";
    $("ideaCategory").value = idea ? idea.category : "";
    $("ideaStatus").value = idea ? idea.status : "New";
    $("ideaNotes").value = idea ? idea.notes : "";

    $("ideaModal").showModal();
}

function saveIdeaFromForm(event) {
    event.preventDefault();

    const title = $("ideaTitle").value.trim();

    if (!title) {
        $("ideaTitle").value = "";
        $("ideaTitle").reportValidity();
        return;
    }

    // Reuse the existing spelling so "story" and "Story" stay one category
    const typed = $("ideaCategory").value.trim();
    const category = [...getCategories(), ...DEFAULT_CATEGORIES]
        .find(name => name.toLowerCase() === typed.toLowerCase()) || typed;

    let idea = findIdea(editingIdeaId);
    const isNew = !idea;

    if (isNew) {
        idea = { id: newId(), videoId: "" };
        state.ideas.unshift(idea);
    }

    Object.assign(idea, { title, category, status: $("ideaStatus").value, notes: $("ideaNotes").value.trim() });

    const saved = saveData("ideas");
    $("ideaModal").close();
    render();
    if (saved) showToast(isNew ? "Idea added." : "Changes saved.");
}

function deleteIdea(id) {
    const index = state.ideas.findIndex(idea => idea.id === id);
    if (index < 0) return;

    const [idea] = state.ideas.splice(index, 1);
    saveData("ideas");
    render();
    showToast("Idea deleted.", () => {
        state.ideas.splice(index, 0, idea);
        saveData("ideas");
    });
}


// SCRIPT WRITER

const SCRIPT_PARTS = [
    ["hook", "Hook", "The first line that stops the scroll...", 3],
    ["narration", "Narration", "The main story or explanation...", 10],
    ["ending", "Ending", "The payoff, call to action or loop back to the start...", 3]
];

function getScript(videoId) {
    return state.scripts.find(script => script.videoId === videoId) || cleanScript({ videoId });
}

function countWords(text) {
    return (text.match(/\S+/g) || []).length;
}

function scriptWords(script) {
    return countWords(`${script.hook} ${script.narration} ${script.ending}`);
}

function describeLength(words) {
    const seconds = Math.round(words / state.settings.wordsPerMinute * 60);
    const time = seconds < 60 ? `${seconds} sec` : `${Math.floor(seconds / 60)} min ${seconds % 60} sec`;
    return `${plural(words, "word")}, about ${time} spoken`;
}

function scriptProgress(videoId) {
    const words = scriptWords(getScript(videoId));
    return words ? plural(words, "word") : "Not started";
}

function renderScripts() {
    const videos = [...state.videos].sort(VIDEO_SORTS.updated);

    if (!findVideo(currentScriptVideoId)) currentScriptVideoId = videos.length ? videos[0].id : null;

    $("scriptList").innerHTML = videos.map(video => `
        <a href="#scripts/${video.id}" class="${video.id === currentScriptVideoId ? "active" : ""}" ${video.id === currentScriptVideoId ? 'aria-current="true"' : ""}>
            <span class="row-title">${escapeHTML(video.title)}</span>
            <span class="muted" data-progress="${video.id}">${escapeHTML(video.status)}, ${scriptProgress(video.id)}</span>
        </a>
    `).join("");

    const video = findVideo(currentScriptVideoId);
    const editor = $("scriptEditor");

    if (!video) {
        editor.innerHTML = '<p class="empty-message">Every script belongs to a video. Add a video to start writing.</p>';
        return;
    }

    const script = getScript(video.id);

    editor.dataset.videoId = video.id;
    editor.innerHTML = `
        <div class="script-header">
            <h2>${escapeHTML(video.title)}</h2>
            <div class="card-actions">
                <button class="secondary-button small-button" data-action="edit-video" data-id="${video.id}">Video Details</button>
                <button class="secondary-button small-button" data-action="copy-script">Copy Script</button>
            </div>
        </div>
        ${video.notes ? `<details class="script-notes"><summary>Your notes for this video</summary><p>${escapeHTML(video.notes)}</p></details>` : ""}
        <div class="form">
            ${SCRIPT_PARTS.map(([part, label, placeholder, rows]) => `
                <label><span class="script-label">${label} <span class="muted" data-words="${part}"></span></span>
                    <textarea data-part="${part}" rows="${rows}" placeholder="${placeholder}">${escapeHTML("\n" + script[part])}</textarea>
                </label>`).join("")}
        </div>
        <div class="script-footer">
            <span id="scriptLength"></span>
            <span id="scriptSaved" class="muted" role="status"></span>
        </div>`;

    updateScriptCounts(script);
}

function updateScriptCounts(script) {
    SCRIPT_PARTS.forEach(([part]) => {
        document.querySelector(`[data-words="${part}"]`).textContent = plural(countWords(script[part]), "word");
    });
    $("scriptLength").textContent = describeLength(scriptWords(script));
}

function handleScriptInput(event) {
    const part = event.target.dataset.part;
    if (!part) return;

    const videoId = $("scriptEditor").dataset.videoId;
    const video = findVideo(videoId);
    if (!video) return;

    const script = getScript(videoId);
    if (!state.scripts.includes(script)) state.scripts.push(script);
    script[part] = event.target.value;

    updateScriptCounts(script);
    document.querySelector(`[data-progress="${videoId}"]`).textContent = `${video.status}, ${scriptProgress(videoId)}`;
    $("scriptSaved").textContent = "Saving...";

    clearTimeout(scriptSaveTimer);
    scriptSaveTimer = setTimeout(flushScript, 400);
}

// Writes a waiting draft right away, for example before leaving the page
function flushScript() {
    if (!scriptSaveTimer) return;
    clearTimeout(scriptSaveTimer);
    scriptSaveTimer = null;

    const saved = saveData("scripts");
    if ($("scriptSaved")) $("scriptSaved").textContent = saved ? "Draft saved" : "Not saved";
}

async function copyScript() {
    const script = getScript(currentScriptVideoId);
    const text = SCRIPT_PARTS.map(([part]) => script[part].trim()).filter(Boolean).join("\n\n");

    if (!text) {
        showToast("There's nothing to copy yet.");
        return;
    }

    try {
        await navigator.clipboard.writeText(text);
        showToast("Script copied.");
    } catch {
        showToast("Your browser blocked copying. Select the text and copy it instead.");
    }
}


// CONTENT CALENDAR

function renderCalendar() {
    const month = calendarMonth.getMonth();
    const first = addDays(calendarMonth, -calendarMonth.getDay());
    const daysInMonth = new Date(calendarMonth.getFullYear(), month + 1, 0).getDate();
    const cells = Math.ceil((calendarMonth.getDay() + daysInMonth) / 7) * 7;
    const today = toDateKey(new Date());

    $("calendarMonth").textContent = calendarMonth.toLocaleDateString(undefined, { month: "long", year: "numeric" });

    $("calendarGrid").innerHTML = Array.from({ length: cells }, (_, index) => {
        const day = addDays(first, index);
        const key = toDateKey(day);
        const videos = state.videos.filter(video => video.publishDate === key);
        const classes = ["calendar-day"];
        if (day.getMonth() !== month) classes.push("outside");
        if (key === today) classes.push("today");
        if (key === selectedDate) classes.push("selected");

        return `
            <div class="${classes.join(" ")}" data-drop="${key}" data-action="select-day" data-date="${key}">
                <button class="day-number" data-action="select-day" data-id="${key}" data-date="${key}"
                    aria-pressed="${key === selectedDate}" aria-label="${formatDate(key)}, ${plural(videos.length, "video")}">${day.getDate()}</button>
                ${videos.map(video => `
                    <button class="calendar-chip status-${video.status.toLowerCase()}" draggable="true" data-action="edit-video" data-id="${video.id}"
                        title="${escapeHTML(video.title)} (${video.status})">${escapeHTML(video.title)}</button>`).join("")}
            </div>`;
    }).join("");

    const selected = state.videos.filter(video => video.publishDate === selectedDate);
    const unscheduled = state.videos.filter(video => !video.publishDate);

    $("selectedDayTitle").textContent = formatDate(selectedDate, { weekday: "long", month: "long", day: "numeric" });
    $("selectedDayList").innerHTML = (selected.length ? selected.map(calendarRow).join("")
        : '<p class="empty-message">Nothing scheduled for this day.</p>')
        + '<button class="secondary-button small-button" data-action="add-video-on-day">+ Add Video On This Day</button>';
    $("unscheduledList").innerHTML = unscheduled.length ? unscheduled.map(calendarRow).join("")
        : '<p class="empty-message">Every video has a date. Drag one here to remove its date.</p>';
}

function calendarRow(video) {
    const title = escapeHTML(video.title);

    return `
        <form class="calendar-row" data-move="${video.id}" draggable="true" data-id="${video.id}">
            <button type="button" class="row-button" data-action="edit-video" data-id="${video.id}">
                <span class="row-title">${title}</span>
                <span class="muted">${video.status}</span>
            </button>
            <input type="date" name="date" value="${video.publishDate || selectedDate}" aria-label="New date for ${title}" required>
            <button class="secondary-button small-button">${video.publishDate ? "Move" : "Schedule"}</button>
        </form>`;
}

function moveVideo(id, date) {
    const video = findVideo(id);
    if (!video || video.publishDate === date || (date && !isDateKey(date))) return;

    const previous = video.publishDate;
    video.publishDate = date;
    touchVideo(video);

    const saved = saveData("videos");
    render();
    if (saved) {
        showToast(date ? `Moved to ${formatDate(date)}.` : "Publish date removed.", () => {
            const current = findVideo(id);
            if (current) current.publishDate = previous;
            saveData("videos");
        });
    }
}

function changeMonth(offset) {
    calendarMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + offset, 1, 12);
    render();
}


// SETTINGS, BACKUP AND RESTORE

function renderSettings() {
    const form = $("settingsForm");
    Object.keys(DEFAULT_SETTINGS).forEach(key => form.elements[key].value = state.settings[key]);
    $("backupSummary").textContent = `Right now you have ${describeData(state)}.`;
}

function describeData(data) {
    return `${plural(data.videos.length, "video")}, ${plural(data.ideas.length, "idea")} and ${plural(data.scripts.length, "script")}`;
}

function downloadBackup() {
    const backup = { app: "CreatorOS", version: 2, exportedAt: new Date().toISOString(), ...state };
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" }));
    link.download = `creatoros-backup-${toDateKey(new Date())}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}

async function readBackup(event) {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file) return;

    try {
        const backup = JSON.parse(await file.text());
        if (!Array.isArray(backup.videos) || !Array.isArray(backup.ideas)) throw new Error("Not a backup");
        pendingRestore = cleanState(backup);
    } catch {
        showToast("That file isn't a CreatorOS backup, so nothing was changed.");
        return;
    }

    $("restoreSummary").textContent = `The backup has ${describeData(pendingRestore)}. It will replace the ${describeData(state)} you have now.`;
    $("restoreModal").showModal();
}

function confirmRestore() {
    if (!pendingRestore) return;

    const previous = state;
    state = pendingRestore;
    pendingRestore = null;
    $("restoreModal").close();

    if (!saveData()) {
        state = previous;
        saveData();
        render();
        showToast("The backup didn't fit in this browser, so your data was left as it was.");
        return;
    }

    render();
    showToast("Backup restored.", () => {
        state = previous;
        saveData();
    });
}


// ONE LISTENER FOR EVERY BUTTON (matched by its data-action)

const ACTIONS = {
    "add-video": () => openVideoEditor(null),
    "edit-video": data => findVideo(data.id) && openVideoEditor(findVideo(data.id)),
    "delete-video": data => deleteVideo(data.id),
    "add-idea": () => openIdeaEditor(null),
    "edit-idea": data => findIdea(data.id) && openIdeaEditor(findIdea(data.id)),
    "delete-idea": data => deleteIdea(data.id),
    "idea-to-video": data => {
        const idea = findIdea(data.id);
        if (idea) openVideoEditor(null, { title: idea.title.slice(0, 200), notes: idea.notes, ideaId: idea.id });
    },
    "close-modal": (data, element) => element.closest("dialog").close(),
    "copy-script": copyScript,
    "select-day": data => {
        selectedDate = data.date;
        render();
    },
    "add-video-on-day": () => openVideoEditor(null, { publishDate: selectedDate }),
    "month-previous": () => changeMonth(-1),
    "month-next": () => changeMonth(1),
    "month-today": () => {
        calendarMonth = startOfMonth(new Date());
        selectedDate = toDateKey(new Date());
        render();
    },
    "backup": downloadBackup,
    "choose-restore": () => $("restoreFile").click(),
    "confirm-restore": confirmRestore,
    "undo": () => {
        const undo = toastUndo;
        toastUndo = null;
        $("toast").hidden = true;
        if (undo) {
            undo();
            render();
        }
    }
};

document.addEventListener("click", event => {
    const element = event.target.closest("[data-action]");
    if (element && Object.hasOwn(ACTIONS, element.dataset.action)) {
        ACTIONS[element.dataset.action](element.dataset, element);
    }
});

document.addEventListener("change", event => {
    const { action, id } = event.target.dataset;

    if (action === "change-status") {
        const video = findVideo(id);
        video.status = event.target.value;
        touchVideo(video);
        saveData("videos");
        render();
    }

    if (action === "change-idea-status") {
        findIdea(id).status = event.target.value;
        saveData("ideas");
        render();
    }
});


// FORMS, FILTERS AND FILE PICKERS

$("videoForm").addEventListener("submit", saveVideoFromForm);
$("ideaForm").addEventListener("submit", saveIdeaFromForm);

$("settingsForm").addEventListener("submit", event => {
    event.preventDefault();
    state.settings = cleanSettings(Object.fromEntries(new FormData(event.target)));
    if (saveData("settings")) showToast("Settings saved.");
    render();
});

["videoSearch", "videoStatusFilter", "videoSort", "ideaSearch", "ideaStatusFilter", "ideaCategoryFilter"]
    .forEach(id => $(id).addEventListener("input", render));

$("chartMetric").addEventListener("input", renderCharts);
$("restoreFile").addEventListener("change", readBackup);
$("scriptEditor").addEventListener("input", handleScriptInput);

$("videoUrl").addEventListener("input", () => {
    $("videoUrlError").textContent = "";
    updateThumbnailPreview();
});

$("videoThumbnail").addEventListener("change", async event => {
    const file = event.target.files[0];
    if (!file) return;

    try {
        pendingThumbnail = await readThumbnail(file);
        updateThumbnailPreview();
    } catch {
        event.target.value = "";
        showToast("That picture couldn't be opened. Try a JPG or PNG.");
    }
});

$("removeThumbnail").addEventListener("click", () => {
    pendingThumbnail = "";
    $("videoThumbnail").value = "";
    updateThumbnailPreview();
});

// A picture that fails to load falls back to the empty thumbnail
document.addEventListener("error", event => {
    if (event.target.matches && event.target.matches(".thumbnail img")) event.target.remove();
}, true);


// CALENDAR DRAGGING

const calendarView = $("view-calendar");

function clearDropTarget() {
    calendarView.querySelectorAll(".drop-target").forEach(element => element.classList.remove("drop-target"));
}

calendarView.addEventListener("dragstart", event => {
    const item = event.target.closest("[draggable]");
    if (!item) return;
    event.dataTransfer.setData("text/plain", item.dataset.id);
    event.dataTransfer.effectAllowed = "move";
});

calendarView.addEventListener("dragover", event => {
    const target = event.target.closest("[data-drop]");
    clearDropTarget();
    if (!target) return;
    event.preventDefault();
    target.classList.add("drop-target");
});

calendarView.addEventListener("dragend", clearDropTarget);

calendarView.addEventListener("drop", event => {
    const target = event.target.closest("[data-drop]");
    clearDropTarget();
    if (!target) return;
    event.preventDefault();
    moveVideo(event.dataTransfer.getData("text/plain"), target.dataset.drop);
});

calendarView.addEventListener("submit", event => {
    event.preventDefault();
    moveVideo(event.target.dataset.move, event.target.elements.date.value);
});


// CHART TOOLTIPS

$("weeklyChart").addEventListener("pointermove", event => {
    if (event.target.dataset.tip) showTooltip(event.target.dataset.tip, event);
    else hideTooltip();
});
$("weeklyChart").addEventListener("pointerleave", hideTooltip);


// WINDOW EVENTS

window.addEventListener("hashchange", openPageFromAddress);
window.addEventListener("pagehide", flushScript);

let resizeTimer = null;
window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => currentView === "dashboard" && renderCharts(), 150);
});

// Picks up changes made in another tab, so the two don't overwrite each other
window.addEventListener("storage", event => {
    if (event.key !== null && !Object.values(STORAGE_KEYS).includes(event.key)) return;
    flushScript();
    loadData();
    render();
});


// START

fillSelect($("videoStatus"), VIDEO_STATUSES.map(status => [status, status]));
fillSelect($("ideaStatus"), IDEA_STATUSES.map(status => [status, status]));
fillSelect($("videoStatusFilter"), [["", "All statuses"], ...VIDEO_STATUSES.map(status => [status, status])]);
fillSelect($("ideaStatusFilter"), [["", "All statuses"], ...IDEA_STATUSES.map(status => [status, status])]);

loadData();
openPageFromAddress();

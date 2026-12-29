
let videos = JSON.parse(localStorage.getItem("creatorVideos")) || [];
let ideas = JSON.parse(localStorage.getItem("creatorIdeas")) || [];

let editingVideoIndex = null;

// SAVE DATA

function saveData() {
    localStorage.setItem("creatorVideos", JSON.stringify(videos));
    localStorage.setItem("creatorIdeas", JSON.stringify(ideas));
}

// DASHBOARD STATISTICS

function updateStats() {
    const totalViews = videos.reduce((sum, video) => {
        return sum + Number(video.views || 0);
    }, 0);

    const totalSubscribers = videos.reduce((sum, video) => {
        return sum + Number(video.subscribers || 0);
    }, 0);

    document.getElementById("totalVideos").textContent = videos.length;
    document.getElementById("totalViews").textContent = totalViews.toLocaleString();
    document.getElementById("totalSubscribers").textContent = totalSubscribers.toLocaleString();
    document.getElementById("totalIdeas").textContent = ideas.length;
}

// DISPLAY VIDEOS

function displayVideos() {
    const videoList = document.getElementById("videoList");

    if (videos.length === 0) {
        videoList.innerHTML =
            '<p class="empty-message">No videos added yet. Add your first video to get started.</p>';
        updateStats();
        return;
    }

    videoList.innerHTML = "";

    videos.forEach((video, index) => {
        const card = document.createElement("div");
        card.className = "video-card";

        card.innerHTML = `
            <div class="video-info">
                <h3>${escapeHTML(video.title)}</h3>
                <p>Last updated: ${escapeHTML(video.updatedAt || "Not recorded")}</p>

                <select class="status-select" data-index="${index}">
                    <option value="Planning" ${video.status === "Planning" ? "selected" : ""}>Planning</option>
                    <option value="Editing" ${video.status === "Editing" ? "selected" : ""}>Editing</option>
                    <option value="Ready" ${video.status === "Ready" ? "selected" : ""}>Ready</option>
                    <option value="Published" ${video.status === "Published" ? "selected" : ""}>Published</option>
                </select>
            </div>

            <div class="video-stats">
                <span>${Number(video.views || 0).toLocaleString()} views</span>
                <span>${Number(video.subscribers || 0).toLocaleString()} subscribers</span>
            </div>

            <div class="video-actions">
                <button class="edit-button" data-index="${index}">Edit</button>
                <button class="delete-button" data-index="${index}">Delete</button>
            </div>
        `;

        videoList.appendChild(card);
    });

    updateStats();
}

// DISPLAY IDEAS

function displayIdeas() {
    const ideaList = document.getElementById("ideaList");

    if (ideas.length === 0) {
        ideaList.innerHTML =
            '<p class="empty-message">Your saved ideas will appear here.</p>';
        updateStats();
        return;
    }

    ideaList.innerHTML = "";

    ideas.forEach((idea, index) => {
        const item = document.createElement("div");
        item.className = "idea-item";

        item.innerHTML = `
            <span>${escapeHTML(idea)}</span>
            <button class="delete-idea" data-index="${index}">Delete</button>
        `;

        ideaList.appendChild(item);
    });

    updateStats();
}

// DISPLAY CONTENT CALENDAR

function displayCalendar() {
    const calendarList = document.getElementById("calendarList");

    const scheduledVideos = videos
        .filter(video => video.publishDate)
        .sort((a, b) => a.publishDate.localeCompare(b.publishDate));

    if (scheduledVideos.length === 0) {
        calendarList.innerHTML =
            '<p class="empty-message">No scheduled videos yet.</p>';
        return;
    }

    calendarList.innerHTML = "";

    scheduledVideos.forEach(video => {
        const item = document.createElement("div");
        item.className = "calendar-item";

        item.innerHTML = `
            <div>
                <h3>${escapeHTML(video.title)}</h3>
                <p>${escapeHTML(video.status)}</p>
            </div>

            <div class="calendar-actions">
                <span>${escapeHTML(video.publishDate)}</span>
                <button class="edit-date-button" data-index="${videos.indexOf(video)}">
                    Edit Date
                </button>
            </div>
        `;

        calendarList.appendChild(item);
    });
}

// ADD VIDEO

function addVideo() {
    editingVideoIndex = null;

    document.getElementById("videoModalTitle").textContent = "Add New Video";
    document.getElementById("saveVideoButton").textContent = "Save Video";
    document.getElementById("videoForm").reset();

    document.getElementById("videoModal").classList.remove("hidden");
}

// EDIT VIDEO

function editVideo(index) {
    const video = videos[index];

    editingVideoIndex = index;

    document.getElementById("videoModalTitle").textContent = "Edit Video";
    document.getElementById("saveVideoButton").textContent = "Save Changes";

    document.getElementById("videoTitle").value = video.title;
    document.getElementById("videoViews").value = video.views;
    document.getElementById("videoSubscribers").value = video.subscribers;
    document.getElementById("videoPublishDate").value = video.publishDate || "";

    document.getElementById("videoModal").classList.remove("hidden");
}

// EDIT PUBLISH DATE

function editPublishDate(index) {
    editVideo(index);
}

// CLOSE VIDEO MODAL

function closeVideoModal() {
    document.getElementById("videoModal").classList.add("hidden");
    document.getElementById("videoForm").reset();

    editingVideoIndex = null;
}

// SAVE VIDEO FORM

document.getElementById("videoForm").addEventListener("submit", (event) => {
    event.preventDefault();

    const title = document.getElementById("videoTitle").value.trim();
    const views = Number(document.getElementById("videoViews").value);
    const subscribers = Number(document.getElementById("videoSubscribers").value);
    const publishDate = document.getElementById("videoPublishDate").value;

    if (
        !title ||
        !Number.isFinite(views) ||
        !Number.isFinite(subscribers) ||
        views < 0 ||
        subscribers < 0 ||
        !publishDate
    ) {
        return;
    }

    if (editingVideoIndex !== null) {
        const video = videos[editingVideoIndex];

        video.title = title;
        video.views = views;
        video.subscribers = subscribers;
        video.publishDate = publishDate;
        video.updatedAt = new Date().toLocaleDateString();

    } else {
        videos.push({
            title,
            views,
            subscribers,
            status: "Planning",
            updatedAt: new Date().toLocaleDateString(),
            publishDate
        });
    }

    saveData();
    displayVideos();
    displayCalendar();
    closeVideoModal();
});

// ADD IDEA

function addIdea() {
    document.getElementById("ideaForm").reset();
    document.getElementById("ideaModal").classList.remove("hidden");
}

function closeIdeaModal() {
    document.getElementById("ideaModal").classList.add("hidden");
    document.getElementById("ideaForm").reset();
}

document.getElementById("addIdeaButton").addEventListener("click", addIdea);

document.getElementById("closeIdeaModal").addEventListener("click", closeIdeaModal);

document.getElementById("cancelIdeaModal").addEventListener("click", closeIdeaModal);

document.getElementById("ideaForm").addEventListener("submit", (event) => {
    event.preventDefault();

    const idea = document.getElementById("ideaTitle").value.trim();

    if (!idea) return;

    ideas.push(idea);

    saveData();
    displayIdeas();
    closeIdeaModal();
});

// DELETE VIDEO

function deleteVideo(index) {
    videos.splice(index, 1);

    saveData();
    displayVideos();
    displayCalendar();
}

// DELETE IDEA

function deleteIdea(index) {
    ideas.splice(index, 1);

    saveData();
    displayIdeas();
}

// PREVENT HTML IN USER INPUT

function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[character]);
}

// VIDEO BUTTON LISTENERS

document.getElementById("addVideoButton").addEventListener("click", addVideo);

document.getElementById("closeVideoModal").addEventListener("click", closeVideoModal);

document.getElementById("cancelVideoModal").addEventListener("click", closeVideoModal);

// VIDEO EDIT AND DELETE

document.getElementById("videoList").addEventListener("click", (event) => {
    const editButton = event.target.closest(".edit-button");
    const deleteButton = event.target.closest(".delete-button");

    if (editButton) {
        editVideo(Number(editButton.dataset.index));
    }

    if (deleteButton) {
        deleteVideo(Number(deleteButton.dataset.index));
    }
});

// VIDEO STATUS CHANGES

document.getElementById("videoList").addEventListener("change", (event) => {
    if (event.target.classList.contains("status-select")) {
        const index = Number(event.target.dataset.index);

        videos[index].status = event.target.value;
        videos[index].updatedAt = new Date().toLocaleDateString();

        saveData();
        displayVideos();
        displayCalendar();
    }
});

// IDEA DELETE LISTENER

document.getElementById("ideaList").addEventListener("click", (event) => {
    const button = event.target.closest(".delete-idea");

    if (button) {
        deleteIdea(Number(button.dataset.index));
    }
});

// CALENDAR DATE EDIT LISTENER

document.getElementById("calendarList").addEventListener("click", (event) => {
    const button = event.target.closest(".edit-date-button");

    if (button) {
        editPublishDate(Number(button.dataset.index));
    }
});

// INITIALIZE DASHBOARD

displayVideos();
displayIdeas();
displayCalendar();
updateStats();

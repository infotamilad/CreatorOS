let videos = JSON.parse(localStorage.getItem("creatorVideos")) || [];

let ideas = JSON.parse(localStorage.getItem("creatorIdeas")) || [];

function saveData() {
    localStorage.setItem("creatorVideos", JSON.stringify(videos));
    localStorage.setItem("creatorIdeas", JSON.stringify(ideas));
}

function updateStats() {
    document.getElementById("totalVideos").textContent = videos.length;

    let totalViews = videos.reduce((sum, videos) => {
        return sum + Number(video.views);
    }, 0);

    let totalSubscribers = videos.reduce((sum, video) => {
        return sum + Number(video.subscribers);
    }, 0);

    document.getElementById("totalViews").textContent =
        totalViews.toLocaleString();

    document.getElementById("totalSubscribers").textContent =
        totalSubscribers.toLocaleString();

    document.getElementById("totalIdeas").textContent = ideas.length;
}

function displayVideos() {
    const videoList = document.getElementById("videoList");

    if (videos.length === 0) {
        videoList.innerHTML =
            '<p class="empty-message">No videos added yet. Add your first video to get started</p>';
        updateStats();
        return;
    }

    videoList.innerHTML = "";

    videos.forEach((video, index) => {
        const card = document.createElement("div");
        card.className = "video-card";

        card.innerHTML = `
            <div class ="video-info">
                <h3>${escapeHTML(video.title)}</h3>
                <p>${escapeHTML(video.status)}</p>
            </div>

            <div class="video-stats">
                <span>${Number(video.views).toLocaleString()} views</span>
                <span>${Number(video.subscribers).toLocaleString()} subscribers</span>
            </div>

            <button class="delete-button" data-index="${index}">
                Delete
            </button>
        `;

        videoList.appendChild(card);
    });

    updateStats();
}

function displayIdeas() {
    const ideaList = document.getElementById("ideaList");

    if (ideas.length === 0) {
        ideaList.innerHTML =
            '<p class="empty-message">Your saved ideas will appear here</p>';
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
}

function addVideo() {
    const title = prompt("Enter video title:");

    if (!title || title.trim() === "") {
        alert("Please enter a video title")
        return;
    }

    const views = prompt("How many views did it receive?", "0");

    if (views === null) return;

    const subscribers = prompt("How many subscribers did you gain?", "0");

    if (subscribers === null) return;

    videos.push({
        title: title.trim(),
        views: Number(views),
        subscribers: Number(subscribers),
        status: "Published"
    })

    saveData();
    displayVideos();

    alert("Video added successfully!");
}

function addIdea() {
    const idea = prompt("Enter your idea:");

    if (!idea || idea.trim() === "") return;

    ideas.push(idea.trim());

    saveData();
    displayIdeas();
}

function deleteVideo(index) {
    videos.splice(index, 1);

    saveData();
    displayVideos();
}

function deleteIdea(index) {
    ideas.splice(index, 1);

    saveData();
    displayIdeas();
}

function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[character]);
}

document.getElementById("addVideoButton").addEventListener("click", addVideo);
document.getElementById("videoList").addEventListener("click", (event) => {
    const button = event.target.closest(".delete-button");

    if (button) {
        deleteVideo(Number(button.dataset.index));
    }
});

document.getElementById("ideaList").addEventListener("click", (event) => {
    const button = event.target.closest(".delete-idea");

    if (button) {
        deleteIdea(Number(button.dataset.index));
    }
});

displayVideos();
displayIdeas();
updateStats();
// Dashboard State Management
const state = {
    updates: [],
    selectedIds: new Set(),
    searchQuery: "",
    selectedCategory: "all",
    sortBy: "newest"
};

// DOM Elements
const elements = {
    btnRefresh: document.getElementById("btn-refresh"),
    lastUpdatedTime: document.getElementById("last-updated-time"),
    syncText: document.getElementById("sync-text"),
    statusDot: document.querySelector(".status-dot"),
    
    // Stats elements
    statTotal: document.getElementById("stat-total-count"),
    statFeatures: document.getElementById("stat-features-count"),
    statAnnouncements: document.getElementById("stat-announcements-count"),
    
    // Filters and Controls
    searchInput: document.getElementById("search-input"),
    categoryTabs: document.getElementById("category-tabs"),
    sortSelect: document.getElementById("sort-select"),
    
    // Selection Banner
    selectionBanner: document.getElementById("selection-banner"),
    selectedCount: document.getElementById("selected-count"),
    btnClearSelection: document.getElementById("btn-clear-selection"),
    btnTweetSelected: document.getElementById("btn-tweet-selected"),
    
    // Feed container
    feedSkeletons: document.getElementById("feed-skeletons"),
    feedEmpty: document.getElementById("feed-empty"),
    feedList: document.getElementById("feed-list"),
    
    // Modal elements
    tweetModal: document.getElementById("tweet-modal"),
    btnCloseModal: document.getElementById("btn-close-modal"),
    tweetTextarea: document.getElementById("tweet-textarea"),
    charCounter: document.getElementById("char-counter"),
    tweetPreviewText: document.getElementById("tweet-preview-text"),
    btnCopyTweet: document.getElementById("btn-copy-tweet"),
    btnPublishTweet: document.getElementById("btn-publish-tweet"),
    copyBtnText: document.getElementById("copy-btn-text"),
    
    // Toast
    toast: document.getElementById("toast-notification"),
    toastMessage: document.getElementById("toast-message")
};

// Initial setup
document.addEventListener("DOMContentLoaded", () => {
    fetchUpdates(false);
    setupEventListeners();
});

// Event Listeners Initialization
function setupEventListeners() {
    // Refresh feed button
    elements.btnRefresh.addEventListener("click", () => {
        fetchUpdates(true);
    });

    // Search bar input
    elements.searchInput.addEventListener("input", (e) => {
        state.searchQuery = e.target.value.trim().toLowerCase();
        renderFeed();
    });

    // Keyboard shortcut (Ctrl + K or Cmd + K) to focus search
    document.addEventListener("keydown", (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === "k") {
            e.preventDefault();
            elements.searchInput.focus();
        }
    });

    // Category Tabs switching
    elements.categoryTabs.addEventListener("click", (e) => {
        const tab = e.target.closest(".filter-tab");
        if (!tab) return;
        
        // Update active class
        document.querySelectorAll(".filter-tab").forEach(t => t.classList.remove("active"));
        tab.classList.add("active");
        
        state.selectedCategory = tab.dataset.category;
        renderFeed();
    });

    // Sorting dropdown
    elements.sortSelect.addEventListener("change", (e) => {
        state.sortBy = e.target.value;
        renderFeed();
    });

    // Clear Selection button
    elements.btnClearSelection.addEventListener("click", () => {
        state.selectedIds.clear();
        updateSelectionBanner();
        // Uncheck all checkboxes
        document.querySelectorAll(".card-checkbox").forEach(cb => cb.checked = false);
    });

    // Tweet Selected button (Bulk Action)
    elements.btnTweetSelected.addEventListener("click", () => {
        openTweetComposer(Array.from(state.selectedIds));
    });

    // Modal Close
    elements.btnCloseModal.addEventListener("click", closeTweetModal);
    elements.tweetModal.addEventListener("click", (e) => {
        if (e.target === elements.tweetModal) {
            closeTweetModal();
        }
    });

    // Live textarea editing
    elements.tweetTextarea.addEventListener("input", (e) => {
        updateTweetPreview(e.target.value);
    });

    // Copy Tweet Draft to Clipboard
    elements.btnCopyTweet.addEventListener("click", () => {
        const text = elements.tweetTextarea.value;
        navigator.clipboard.writeText(text).then(() => {
            showToast("Copied to clipboard!");
            elements.copyBtnText.textContent = "Copied!";
            setTimeout(() => {
                elements.copyBtnText.textContent = "Copy Post";
            }, 2000);
        }).catch(err => {
            showToast("Failed to copy text.");
            console.error("Clipboard copy error:", err);
        });
    });

    // Post to X / Twitter
    elements.btnPublishTweet.addEventListener("click", () => {
        const text = elements.tweetTextarea.value;
        if (text.length > 280) {
            showToast("Your post exceeds the 280 character limit.");
            return;
        }
        const tweetUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
        window.open(tweetUrl, "_blank", "width=600,height=400,resizable=yes");
        closeTweetModal();
    });
}

// Fetch Updates from backend API
async function fetchUpdates(forceRefresh = false) {
    try {
        setLoadingState(true);
        const url = `/api/updates${forceRefresh ? '?force_refresh=true' : ''}`;
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        
        const resData = await response.json();
        
        if (resData.status === "success" || resData.status === "partial_success") {
            state.updates = resData.data;
            state.selectedIds.clear();
            updateSelectionBanner();
            
            // Render UI
            updateSyncStatus(resData.last_updated, resData.cached);
            updateStats(state.updates);
            renderFeed();
            
            if (resData.status === "partial_success") {
                showToast(resData.message || "Displaying cached release notes.");
            } else if (forceRefresh) {
                showToast("Release notes refreshed!");
            }
        } else {
            throw new Error(resData.message || "Failed to parse feed data");
        }
    } catch (error) {
        console.error("Error fetching release notes:", error);
        showToast("Error updating release notes feed.");
        // If we have no data, show empty/error state
        if (state.updates.length === 0) {
            showEmptyState(true);
        }
    } finally {
        setLoadingState(false);
    }
}

// Loading Spinner toggles
function setLoadingState(isLoading) {
    if (isLoading) {
        elements.btnRefresh.classList.add("refreshing");
        elements.btnRefresh.disabled = true;
        elements.statusDot.className = "status-dot loading";
        elements.syncText.textContent = "Syncing feed...";
        
        elements.feedSkeletons.classList.remove("hidden");
        elements.feedList.classList.add("hidden");
        elements.feedEmpty.classList.add("hidden");
    } else {
        elements.btnRefresh.classList.remove("refreshing");
        elements.btnRefresh.disabled = false;
        elements.statusDot.className = "status-dot pulsing";
    }
}

// Update Sync header information
function updateSyncStatus(timestamp, isCached) {
    const date = new Date(timestamp * 1000);
    const timeString = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    elements.lastUpdatedTime.textContent = `Sync: ${timeString}`;
    elements.syncText.textContent = isCached ? "Cached Feed" : "Live Feed";
}

// Compute and update stats counters
function updateStats(items) {
    let total = items.length;
    let features = 0;
    let announcements = 0;

    items.forEach(item => {
        const cat = categorize(item.category);
        if (cat === "feature") features++;
        else if (cat === "announcement") announcements++;
    });

    elements.statTotal.textContent = total;
    elements.statFeatures.textContent = features;
    elements.statAnnouncements.textContent = announcements;
}

// Normalizes categories from raw string
function categorize(rawCategory) {
    if (!rawCategory) return "other";
    const cat = rawCategory.toLowerCase();
    
    if (cat.includes("feature")) return "feature";
    if (cat.includes("announcement") || cat.includes("general")) return "announcement";
    
    return "other";
}

// Render filtered/sorted feed
function renderFeed() {
    elements.feedSkeletons.classList.add("hidden");
    
    // Filter updates
    let filtered = state.updates.filter(item => {
        // Category Filter
        const cat = categorize(item.category);
        if (state.selectedCategory !== "all" && cat !== state.selectedCategory) {
            return false;
        }
        
        // Search Filter
        if (state.searchQuery) {
            const cleanText = stripHtml(item.html).toLowerCase();
            const dateMatch = item.date.toLowerCase().includes(state.searchQuery);
            const categoryMatch = item.category.toLowerCase().includes(state.searchQuery);
            const bodyMatch = cleanText.includes(state.searchQuery);
            
            return dateMatch || categoryMatch || bodyMatch;
        }
        
        return true;
    });

    // Sort updates
    filtered.sort((a, b) => {
        // Feed returns newest first from index
        // If sorting oldest first, reverse typical order
        const order = state.sortBy === "newest" ? 1 : -1;
        
        // Standard parsed ISO format: '2026-06-16T00:00:00-07:00'
        const dateA = new Date(a.updated || 0);
        const dateB = new Date(b.updated || 0);
        
        return (dateB - dateA) * order;
    });

    if (filtered.length === 0) {
        showEmptyState(true);
        elements.feedList.classList.add("hidden");
    } else {
        showEmptyState(false);
        elements.feedList.innerHTML = "";
        
        filtered.forEach(item => {
            const card = createCardElement(item);
            elements.feedList.appendChild(card);
        });
        
        elements.feedList.classList.remove("hidden");
    }
}

// Card Creation DOM Node
function createCardElement(item) {
    const card = document.createElement("article");
    const categoryClass = categorize(item.category);
    
    card.className = `update-card ${categoryClass}`;
    card.dataset.id = item.id;

    // Checkbox selected state
    const isChecked = state.selectedIds.has(item.id);

    // Dynamic Category Badge markup
    let badgeText = item.category;
    let badgeClass = `badge badge-${categoryClass}`;

    card.innerHTML = `
        <div class="card-select-wrapper">
            <label class="checkbox-custom" title="Select for bulk tweeting">
                <input type="checkbox" class="card-checkbox" data-id="${item.id}" ${isChecked ? 'checked' : ''}>
                <span class="checkmark"></span>
            </label>
        </div>
        <div class="card-main">
            <div class="card-header">
                <div class="card-meta">
                    <span class="badge ${badgeClass}">${badgeText}</span>
                    <time class="card-date" datetime="${item.updated}">${item.date}</time>
                </div>
            </div>
            <div class="card-body">
                ${item.html}
            </div>
            <div class="card-footer">
                <button class="btn-card-tweet" data-id="${item.id}" title="Tweet this update">
                    <svg viewBox="0 0 24 24" fill="currentColor">
                        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
                    </svg>
                    Tweet Update
                </button>
            </div>
        </div>
    `;

    // Hook up Card selection checkbox
    const checkbox = card.querySelector(".card-checkbox");
    checkbox.addEventListener("change", (e) => {
        if (e.target.checked) {
            state.selectedIds.add(item.id);
        } else {
            state.selectedIds.delete(item.id);
        }
        updateSelectionBanner();
    });

    // Hook up "Tweet Update" click on individual card
    const tweetBtn = card.querySelector(".btn-card-tweet");
    tweetBtn.addEventListener("click", () => {
        openTweetComposer([item.id]);
    });

    // Fix anchor tags in feed body to open in new tab
    card.querySelectorAll(".card-body a").forEach(link => {
        link.target = "_blank";
        link.rel = "noopener noreferrer";
    });

    return card;
}

// Show empty feed helper
function showEmptyState(show) {
    if (show) {
        elements.feedEmpty.classList.remove("hidden");
    } else {
        elements.feedEmpty.classList.add("hidden");
    }
}

// Update the selected updates bulk banner
function updateSelectionBanner() {
    const size = state.selectedIds.size;
    if (size > 0) {
        elements.selectedCount.textContent = size;
        elements.selectionBanner.classList.remove("hidden");
    } else {
        elements.selectionBanner.classList.add("hidden");
    }
}

// Clean HTML tags helper to construct tweet text
function stripHtml(html) {
    const tempDiv = document.createElement("div");
    tempDiv.innerHTML = html;
    
    // Replace anchor tags with their labels and URLs in parentheses
    tempDiv.querySelectorAll("a").forEach(a => {
        const text = a.textContent;
        const href = a.getAttribute("href");
        if (href && !href.startsWith("#") && text !== href) {
            // Keep it simple, inline URL format
            a.textContent = `${text} (${href})`;
        }
    });

    return tempDiv.textContent || tempDiv.innerText || "";
}

// Generate the draft tweet text
function generateTweetDraft(ids) {
    const items = state.updates.filter(item => ids.includes(item.id));
    if (items.length === 0) return "";

    if (items.length === 1) {
        const item = items[0];
        const rawText = stripHtml(item.html);
        // Clean double spaces and linebreaks
        const cleanText = rawText.replace(/\s+/g, " ").trim();
        
        let draftText = `BigQuery Update (${item.date}): `;
        
        // Character Budget:
        // Max: 280
        // Prefix is ~32 chars, hashtag footer is ~24 chars
        // Budget for description is 224 chars.
        const footer = ` #BigQuery #GoogleCloud`;
        const descriptionLimit = 280 - draftText.length - footer.length - 3; // -3 for '...'
        
        if (cleanText.length > descriptionLimit) {
            draftText += cleanText.substring(0, descriptionLimit) + "...";
        } else {
            draftText += cleanText;
        }
        
        draftText += footer;
        return draftText;
    } else {
        // Bulk updates tweet
        let draftText = `BigQuery Release Notes (${items[0].date}):\n\n`;
        const footer = `\n#BigQuery #GoogleCloud`;
        
        // Sort items by category
        items.forEach(item => {
            const cleanText = stripHtml(item.html).replace(/\s+/g, " ").trim();
            const summary = cleanText.length > 50 ? cleanText.substring(0, 47) + "..." : cleanText;
            draftText += `• [${item.category}] ${summary}\n`;
        });

        // Truncate list if it overflows 280 limit
        const limit = 280 - footer.length;
        if (draftText.length > limit) {
            draftText = draftText.substring(0, limit - 3) + "...";
        }
        
        draftText += footer;
        return draftText;
    }
}

// Open Tweet Modal with preloaded text
function openTweetComposer(ids) {
    const draftText = generateTweetDraft(ids);
    elements.tweetTextarea.value = draftText;
    updateTweetPreview(draftText);
    
    // Reveal Modal
    elements.tweetModal.classList.remove("hidden");
    elements.tweetTextarea.focus();
}

// Close Tweet Modal
function closeTweetModal() {
    elements.tweetModal.classList.add("hidden");
}

// Update live character counter and preview
function updateTweetPreview(text) {
    const len = text.length;
    elements.charCounter.textContent = `${len} / 280`;
    elements.tweetPreviewText.textContent = text || "Start typing to see the preview...";
    
    // Style text warning levels
    elements.charCounter.className = "char-counter";
    if (len > 280) {
        elements.charCounter.classList.add("danger");
        elements.btnPublishTweet.disabled = true;
    } else if (len > 250) {
        elements.charCounter.classList.add("warning");
        elements.btnPublishTweet.disabled = false;
    } else {
        elements.btnPublishTweet.disabled = false;
    }
}

// Toast Helper
function showToast(message) {
    elements.toastMessage.textContent = message;
    elements.toast.classList.remove("hidden");
    
    // Auto fadeout toast
    if (window.toastTimeout) {
        clearTimeout(window.toastTimeout);
    }
    
    window.toastTimeout = setTimeout(() => {
        elements.toast.classList.add("hidden");
    }, 3000);
}

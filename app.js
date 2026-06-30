let currentTab = 'single';
let processedBulkItems = [];

function switchTab(tabName) {
    currentTab = tabName;
    document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
    document.querySelectorAll('.downloader-section').forEach(sec => sec.classList.remove('active'));

    document.getElementById(`tab-${tabName}`).classList.add('active');
    document.getElementById(`section-${tabName}`).classList.add('active');

    hideError();
}

function clearInput(inputId) {
    document.getElementById(inputId).value = '';
}

function clearBulkTextarea() {
    document.getElementById('bulk-urls').value = '';
    updateLinkCount();
}

function updateLinkCount() {
    const text = document.getElementById('bulk-urls').value;
    const lines = text.split('\n').map(l => l.trim()).filter(l => l.length > 0);
    document.getElementById('link-count').textContent = `${lines.length} link${lines.length !== 1 ? 's' : ''}`;
}

function showError(msg) {
    const box = document.getElementById('error-box');
    const txt = document.getElementById('error-message');
    txt.textContent = msg;
    box.style.display = 'flex';
}

function hideError() {
    document.getElementById('error-box').style.display = 'none';
}

function showLoader(text, showProgress = false) {
    document.getElementById('loader').style.display = 'flex';
    document.getElementById('loader-status').textContent = text;
    const pWrap = document.getElementById('progress-bar-wrap');
    if (showProgress) {
        pWrap.style.display = 'block';
        document.getElementById('progress-bar').style.width = '0%';
    } else {
        pWrap.style.display = 'none';
    }
}

function hideLoader() {
    document.getElementById('loader').style.display = 'none';
}

// Single Reel Fetching
async function processSingle() {
    hideError();
    const url = document.getElementById('single-url').value.trim();

    if (!url) {
        showError('Please paste a valid Instagram Reel or Video link.');
        return;
    }

    showLoader('Fetching Reel media details...');
    document.getElementById('results-section').style.display = 'none';

    try {
        const response = await fetch('/api/extract', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url })
        });

        const data = await response.json();
        hideLoader();

        if (data.success) {
            processedBulkItems = [data];
            renderReelCards([data]);
            document.getElementById('btn-download-zip').style.display = 'none';
        } else {
            showError(data.error || 'Failed to extract video. Please check the URL.');
        }
    } catch (err) {
        hideLoader();
        showError('Server connection error. Please make sure backend is running.');
    }
}

// Bulk Reel Fetching
async function processBulk() {
    hideError();
    const text = document.getElementById('bulk-urls').value;
    const urls = text.split('\n').map(l => l.trim()).filter(l => l.length > 0);

    if (urls.length === 0) {
        showError('Please paste at least one Instagram Reel link.');
        return;
    }

    if (urls.length > 20) {
        showError('Maximum 20 links allowed at once for bulk processing.');
        return;
    }

    showLoader(`Processing ${urls.length} Reels... Please wait`);
    document.getElementById('results-section').style.display = 'none';

    try {
        const response = await fetch('/api/extract-bulk', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ urls })
        });

        const data = await response.json();
        hideLoader();

        if (data.results && data.results.length > 0) {
            const validItems = data.results.filter(r => r.success);
            processedBulkItems = validItems;

            if (validItems.length === 0) {
                showError('Could not extract any valid videos from the provided links.');
                return;
            }

            renderReelCards(validItems);

            if (validItems.length > 1) {
                document.getElementById('btn-download-zip').style.display = 'inline-flex';
            } else {
                document.getElementById('btn-download-zip').style.display = 'none';
            }
        } else {
            showError('Bulk processing failed.');
        }
    } catch (err) {
        hideLoader();
        showError('Server connection error during bulk extraction.');
    }
}

// Profile Reels Fetching by Username
async function processProfile() {
    hideError();
    const username = document.getElementById('profile-username').value.trim();

    if (!username) {
        showError('Please enter an Instagram Username / ID.');
        return;
    }

    showLoader(`Searching & extracting Reels for @${username.replace(/^@/, '')}...`);
    document.getElementById('results-section').style.display = 'none';

    try {
        const response = await fetch('/api/extract-profile', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username })
        });

        const data = await response.json();
        hideLoader();

        if (data.success && data.reels && data.reels.length > 0) {
            processedBulkItems = data.reels;
            renderReelCards(data.reels);

            if (data.reels.length > 1) {
                document.getElementById('btn-download-zip').style.display = 'inline-flex';
            } else {
                document.getElementById('btn-download-zip').style.display = 'none';
            }
        } else {
            showError(data.error || `No public Reels found for @${username}. Make sure account is public.`);
        }
    } catch (err) {
        hideLoader();
        showError('Server connection error during profile extraction.');
    }
}

// Render dynamic Reel preview cards in grid
function renderReelCards(items) {
    const grid = document.getElementById('reels-grid');
    grid.innerHTML = '';
    document.getElementById('results-count').textContent = items.length;

    items.forEach((item, index) => {
        const card = document.createElement('div');
        card.className = 'reel-card';

        const thumb = item.thumbnailUrl || 'https://images.unsplash.com/photo-1611162617474-5b21e879e113?w=500&auto=format&fit=crop';
        const proxyDownloadUrl = `/api/proxy-download?videoUrl=${encodeURIComponent(item.videoUrl)}&filename=reel_${item.shortcode || index + 1}`;

        card.innerHTML = `
            <div class="thumb-wrapper">
                <img src="${thumb}" alt="Reel Thumbnail" onerror="this.src='https://images.unsplash.com/photo-1611162617474-5b21e879e113?w=500&auto=format&fit=crop'">
                <div class="play-badge"><i class="fa-solid fa-play"></i></div>
            </div>
            <div class="reel-info">
                <div class="reel-title">${escapeHtml(item.title || 'Instagram Reel')}</div>
                <a href="${proxyDownloadUrl}" class="btn-download" target="_blank">
                    <i class="fa-solid fa-download"></i> Download MP4
                </a>
            </div>
        `;
        grid.appendChild(card);
    });

    document.getElementById('results-section').style.display = 'flex';
}

function downloadAllZip() {
    if (!processedBulkItems || processedBulkItems.length === 0) return;

    const itemsToZip = processedBulkItems.map(item => ({
        videoUrl: item.videoUrl,
        title: item.title,
        shortcode: item.shortcode
    }));

    showLoader('Packaging all Reels into ZIP archive...');

    fetch('/api/download-zip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: itemsToZip })
    })
    .then(res => res.blob())
    .then(blob => {
        hideLoader();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.style.display = 'none';
        a.href = url;
        a.download = `instagram_reels_bulk_${Date.now()}.zip`;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
    })
    .catch(err => {
        hideLoader();
        showError('Failed to generate ZIP archive.');
    });
}

function escapeHtml(str) {
    return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
}

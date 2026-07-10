/**
 * Main Application JavaScript
 * Handles file upload, drag-and-drop, preview, and analysis triggering.
 */

let currentFileId = null;

// ── Drag & Drop Setup ──
const dropZone = document.getElementById('dropZone');
const fileInput = document.getElementById('fileInput');

dropZone.addEventListener('click', () => fileInput.click());
dropZone.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.classList.add('dragover'); });
dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));
dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('dragover');
    if (e.dataTransfer.files.length) handleFile(e.dataTransfer.files[0]);
});
fileInput.addEventListener('change', (e) => {
    if (e.target.files.length) handleFile(e.target.files[0]);
});

/**
 * Upload file to server and show preview
 */
async function handleFile(file) {
    const maxSize = 50 * 1024 * 1024;
    if (file.size > maxSize) {
        alert('File too large. Maximum size is 50MB.');
        return;
    }

    const allowed = ['csv', 'json', 'txt', 'log'];
    const ext = file.name.split('.').pop().toLowerCase();
    if (!allowed.includes(ext)) {
        alert('Invalid file type. Allowed: ' + allowed.join(', '));
        return;
    }

    // Show progress
    const progressContainer = document.getElementById('progressContainer');
    const progressFill = document.getElementById('progressFill');
    const progressText = document.getElementById('progressText');
    progressContainer.style.display = 'block';
    progressFill.style.width = '30%';
    progressText.textContent = 'Uploading...';

    const formData = new FormData();
    formData.append('file', file);

    try {
        const response = await fetch('/upload', { method: 'POST', body: formData });
        progressFill.style.width = '70%';
        const data = await response.json();

        if (data.error) {
            progressText.textContent = 'Error: ' + data.error;
            progressFill.style.width = '100%';
            progressFill.style.background = 'var(--accent-red)';
            return;
        }

        progressFill.style.width = '100%';
        progressText.textContent = 'Upload complete!';
        currentFileId = data.file_id;

        // Show preview
        showPreview(data);

        setTimeout(() => { progressContainer.style.display = 'none'; }, 1500);
    } catch (err) {
        progressText.textContent = 'Upload failed: ' + err.message;
    }
}

/**
 * Display data preview table
 */
function showPreview(data) {
    const section = document.getElementById('previewSection');
    const table = document.getElementById('previewTable');
    const info = document.getElementById('fileInfo');

    info.textContent = `${data.filename} · ${data.total_rows} rows · ${data.columns.length} columns · ${formatSize(data.file_size)}`;

    let html = '<thead><tr>';
    data.columns.forEach(col => { html += `<th>${escapeHtml(col)}</th>`; });
    html += '</tr></thead><tbody>';

    data.preview.forEach(row => {
        html += '<tr>';
        data.columns.forEach(col => {
            html += `<td>${escapeHtml(String(row[col] ?? ''))}</td>`;
        });
        html += '</tr>';
    });
    html += '</tbody>';

    table.innerHTML = html;
    section.style.display = 'block';
    section.scrollIntoView({ behavior: 'smooth' });
}

/**
 * Trigger anomaly detection analysis
 */
async function analyzeFile() {
    if (!currentFileId) return;

    document.getElementById('loadingSection').style.display = 'block';
    document.getElementById('resultsSection').style.display = 'none';
    document.getElementById('analyzeBtn').disabled = true;

    try {
        const response = await fetch(`/analyze/${currentFileId}`, { method: 'POST' });
        const data = await response.json();

        document.getElementById('loadingSection').style.display = 'none';

        if (data.error) {
            alert('Analysis failed: ' + data.error);
            document.getElementById('analyzeBtn').disabled = false;
            return;
        }

        // Show quick results then redirect to dashboard
        showQuickResults(data);

        // Check for alerts
        if (data.stats.zero_day_attacks > 0) {
            triggerAlert(data.stats.zero_day_attacks);
        }

    } catch (err) {
        document.getElementById('loadingSection').style.display = 'none';
        alert('Analysis failed: ' + err.message);
        document.getElementById('analyzeBtn').disabled = false;
    }
}

/**
 * Show quick results summary before redirecting to dashboard
 */
function showQuickResults(data) {
    const section = document.getElementById('resultsSection');
    section.style.display = 'block';
    section.innerHTML = `
        <div class="stats-grid">
            <div class="stat-card"><div class="stat-value">${data.stats.total_records}</div><div class="stat-label">Records Analyzed</div></div>
            <div class="stat-card stat-warning"><div class="stat-value">${data.stats.anomalies_detected}</div><div class="stat-label">Anomalies</div></div>
            <div class="stat-card stat-danger"><div class="stat-value">${data.stats.zero_day_attacks}</div><div class="stat-label">Zero-Day Attacks</div></div>
            <div class="stat-card stat-info"><div class="stat-value">${data.stats.attack_percentage}%</div><div class="stat-label">Attack Rate</div></div>
        </div>
        <div style="text-align:center;margin-top:1.5rem;">
            <a href="/dashboard/${data.analysis_id}" class="btn btn-primary">📊 View Full Dashboard</a>
        </div>
    `;
    section.scrollIntoView({ behavior: 'smooth' });
}

/**
 * Trigger visual and audio alert for detected attacks
 */
function triggerAlert(count) {
    // Sound alert
    try { document.getElementById('alertSound').play(); } catch(e) {}

    // Popup warning
    const popup = document.createElement('div');
    popup.style.cssText = 'position:fixed;top:20px;right:20px;background:#ff4455;color:#fff;padding:1.5rem;border-radius:12px;z-index:999;animation:slideIn 0.3s ease;box-shadow:0 0 30px rgba(255,68,85,0.5);';
    popup.innerHTML = `<strong>🚨 ALERT</strong><br>${count} potential Zero-Day attack(s) detected!<br><small>Click to dismiss</small>`;
    popup.onclick = () => popup.remove();
    document.body.appendChild(popup);
    setTimeout(() => popup.remove(), 8000);
}

/**
 * Navigate to real-time streaming mode
 */
function startStreaming() {
    if (currentFileId) {
        window.location.href = `/stream/${currentFileId}`;
    }
}

// ── Utilities ──
function formatSize(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / 1048576).toFixed(1) + ' MB';
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

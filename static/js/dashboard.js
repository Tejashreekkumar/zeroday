/**
 * Dashboard JavaScript
 * Handles chart rendering, results table with pagination,
 * explanation modal, and feedback system.
 */

const PAGE_SIZE = 25;
let currentPage = 1;
let filteredResults = [...allResults];

// ── Initialize Charts ──
document.addEventListener('DOMContentLoaded', () => {
    renderDistributionChart();
    renderFeatureChart();
    renderScoreChart();
    renderHeatmapChart();
    renderResultsTable();
});

function renderDistributionChart() {
    const ctx = document.getElementById('distributionChart').getContext('2d');
    new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: ['Normal', 'Suspicious', 'Zero-Day Attack'],
            datasets: [{
                data: [stats.normal, stats.suspicious, stats.zero_day_attacks],
                backgroundColor: ['#00ff88', '#ffaa00', '#ff4455'],
                borderWidth: 0
            }]
        },
        options: {
            responsive: true,
            plugins: {
                legend: { labels: { color: '#e0e6ed', padding: 15 } }
            }
        }
    });
}

function renderFeatureChart() {
    const ctx = document.getElementById('featureChart').getContext('2d');
    const labels = Object.keys(featureImportance).slice(0, 10);
    const values = labels.map(k => featureImportance[k]);

    new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [{
                label: 'Importance',
                data: values,
                backgroundColor: '#00aaff',
                borderRadius: 4
            }]
        },
        options: {
            indexAxis: 'y',
            responsive: true,
            scales: {
                x: { grid: { color: '#1e2d3d' }, ticks: { color: '#8892a0' } },
                y: { grid: { display: false }, ticks: { color: '#e0e6ed', font: { size: 11 } } }
            },
            plugins: { legend: { display: false } }
        }
    });
}

function renderScoreChart() {
    const ctx = document.getElementById('scoreChart').getContext('2d');
    const scores = allResults.map(r => r.anomaly_score);
    const bins = 30;
    const min = Math.min(...scores);
    const max = Math.max(...scores);
    const step = (max - min) / bins || 1;
    const histogram = Array(bins).fill(0);
    scores.forEach(s => {
        const idx = Math.min(Math.floor((s - min) / step), bins - 1);
        histogram[idx]++;
    });
    const labels = histogram.map((_, i) => (min + i * step).toFixed(2));

    new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [{
                label: 'Frequency',
                data: histogram,
                backgroundColor: histogram.map((_, i) => {
                    const val = min + i * step;
                    if (val <= -0.3) return '#ff4455';
                    if (val <= -0.1) return '#ffaa00';
                    return '#00ff88';
                }),
                borderRadius: 2
            }]
        },
        options: {
            responsive: true,
            scales: {
                x: { grid: { color: '#1e2d3d' }, ticks: { color: '#8892a0', maxTicksLimit: 10 } },
                y: { grid: { color: '#1e2d3d' }, ticks: { color: '#8892a0' } }
            },
            plugins: { legend: { display: false } }
        }
    });
}

function renderHeatmapChart() {
    const ctx = document.getElementById('heatmapChart').getContext('2d');
    const scores = allResults.map(r => r.anomaly_score);
    const colors = scores.map(s => {
        if (s <= -0.3) return '#ff4455';
        if (s <= -0.1) return '#ffaa00';
        return '#00ff8855';
    });

    new Chart(ctx, {
        type: 'bar',
        data: {
            labels: allResults.map(r => r.row_number),
            datasets: [{
                label: 'Anomaly Score',
                data: scores,
                backgroundColor: colors,
                borderWidth: 0,
                barPercentage: 1.0,
                categoryPercentage: 1.0
            }]
        },
        options: {
            responsive: true,
            scales: {
                x: { display: false },
                y: { grid: { color: '#1e2d3d' }, ticks: { color: '#8892a0' } }
            },
            plugins: { legend: { display: false } }
        }
    });
}

// ── Results Table ──
function filterResults() {
    const filter = document.getElementById('filterClassification').value;
    filteredResults = filter === 'all' ? [...allResults] : allResults.filter(r => r.classification === filter);
    currentPage = 1;
    renderResultsTable();
}

function renderResultsTable() {
    const body = document.getElementById('resultsBody');
    const start = (currentPage - 1) * PAGE_SIZE;
    const pageData = filteredResults.slice(start, start + PAGE_SIZE);

    body.innerHTML = pageData.map(r => {
        const rowClass = r.classification === 'Zero-Day Attack' ? 'row-attack' :
                         r.classification === 'Suspicious' ? 'row-suspicious' : 'row-normal';
        const classBadge = r.classification === 'Zero-Day Attack' ? 'badge-attack' :
                           r.classification === 'Suspicious' ? 'badge-suspicious' : 'badge-normal';
        const riskBadge = r.risk_level === 'High' ? 'badge-high' :
                          r.risk_level === 'Medium' ? 'badge-medium' : 'badge-low';

        return `<tr class="${rowClass}">
            <td>${r.row_number}</td>
            <td>${r.anomaly_score}</td>
            <td>${r.prediction}</td>
            <td><span class="badge ${classBadge}">${r.classification}</span></td>
            <td><span class="badge ${riskBadge}">${r.risk_level}</span></td>
            <td><button class="btn btn-sm" onclick="showExplanation(${r.row_number})">🔍 Explain</button></td>
        </tr>`;
    }).join('');

    renderPagination();
}

function renderPagination() {
    const totalPages = Math.ceil(filteredResults.length / PAGE_SIZE);
    const pagination = document.getElementById('pagination');
    if (totalPages <= 1) { pagination.innerHTML = ''; return; }

    let html = '';
    const start = Math.max(1, currentPage - 3);
    const end = Math.min(totalPages, currentPage + 3);

    if (currentPage > 1) html += `<button onclick="goToPage(${currentPage-1})">‹</button>`;
    for (let i = start; i <= end; i++) {
        html += `<button class="${i === currentPage ? 'active' : ''}" onclick="goToPage(${i})">${i}</button>`;
    }
    if (currentPage < totalPages) html += `<button onclick="goToPage(${currentPage+1})">›</button>`;
    pagination.innerHTML = html;
}

function goToPage(page) { currentPage = page; renderResultsTable(); }

// ── Explanation Modal ──
async function showExplanation(rowNumber) {
    const modal = document.getElementById('explainModal');
    const content = document.getElementById('explainContent');

    try {
        const res = await fetch(`/explain/${analysisId}/${rowNumber}`);
        const data = await res.json();

        let featuresHtml = '';
        if (data.top_features) {
            const maxVal = Math.max(...Object.values(data.top_features).map(Math.abs), 0.001);
            featuresHtml = Object.entries(data.top_features).map(([feat, val]) => {
                const width = Math.min(Math.abs(val) / maxVal * 100, 100);
                const color = val < 0 ? '#ff4455' : '#00aaff';
                return `<div class="feature-bar">
                    <span class="feature-bar-label">${feat}</span>
                    <div style="flex:1;background:#1a2535;border-radius:4px;height:8px;">
                        <div class="feature-bar-fill" style="width:${width}%;background:${color};"></div>
                    </div>
                    <span style="font-size:0.8rem;color:${color};min-width:60px;text-align:right;">${val}</span>
                </div>`;
            }).join('');
        }

        content.innerHTML = `
            <div style="margin-bottom:1rem;">
                <span class="badge ${data.classification === 'Zero-Day Attack' ? 'badge-attack' : data.classification === 'Suspicious' ? 'badge-suspicious' : 'badge-normal'}">${data.classification}</span>
                <span class="badge ${data.risk_level === 'High' ? 'badge-high' : data.risk_level === 'Medium' ? 'badge-medium' : 'badge-low'}">${data.risk_level} Risk</span>
            </div>
            <p><strong>Row:</strong> ${data.row_number} &nbsp; <strong>Score:</strong> ${data.anomaly_score}</p>
            <p style="margin-top:0.5rem;color:var(--text-secondary);">${data.explanation}</p>
            <h4 style="margin-top:1rem;">Top Contributing Features:</h4>
            ${featuresHtml || '<p>No feature data available</p>'}
        `;

        // Feedback buttons
        document.getElementById('feedbackButtons').innerHTML = `
            <button class="btn btn-sm" onclick="submitFeedback(${rowNumber}, '${data.classification}', 'correct')">✓ Correct</button>
            <button class="btn btn-sm" onclick="submitFeedback(${rowNumber}, '${data.classification}', 'Normal')">Normal</button>
            <button class="btn btn-sm" onclick="submitFeedback(${rowNumber}, '${data.classification}', 'Suspicious')">Suspicious</button>
            <button class="btn btn-sm btn-danger" onclick="submitFeedback(${rowNumber}, '${data.classification}', 'Zero-Day Attack')">Attack</button>
        `;

        modal.classList.add('show');
    } catch (e) {
        content.innerHTML = '<p>Failed to load explanation.</p>';
        modal.classList.add('show');
    }
}

function closeModal() {
    document.getElementById('explainModal').classList.remove('show');
}

async function submitFeedback(rowNumber, original, userClass) {
    await fetch('/feedback', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
            analysis_id: analysisId,
            row_number: rowNumber,
            original_classification: original,
            user_classification: userClass === 'correct' ? original : userClass
        })
    });
    alert('Feedback submitted. Thank you!');
    closeModal();
}

// Close modal on outside click
document.getElementById('explainModal').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeModal();
});

const searchForm = document.getElementById('search-form');
const countryInput = document.getElementById('country-input');
const resultsGrid = document.getElementById('results-grid');
const resultsTitle = document.getElementById('results-title');
const statusMessage = document.getElementById('status-message');
const statCount = document.getElementById('stat-count');
const statPopulation = document.getElementById('stat-population');
const statArea = document.getElementById('stat-area');
const regionChips = document.getElementById('region-chips');
const compareForm = document.getElementById('compare-form');
const compareFirst = document.getElementById('compare-first');
const compareSecond = document.getElementById('compare-second');
const compareOutput = document.getElementById('compare-output');
const cardTemplate = document.getElementById('country-card-template');

let activeRegion = 'africa';

function formatNumber(value) {
    return new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(Number(value || 0));
}

function setStatus(message, tone = 'neutral') {
    statusMessage.textContent = message;
    statusMessage.dataset.tone = tone;
}

function clearResults(message) {
    resultsGrid.innerHTML = '';
    resultsTitle.textContent = message;
    statCount.textContent = '0';
    statPopulation.textContent = '0';
    statArea.textContent = '0';
}

function renderMetrics(country) {
    const entries = [
        ['Capital', country.capital || 'N/A'],
        ['Region', country.region || 'N/A'],
        ['Population', formatNumber(country.population)],
        ['Area', `${formatNumber(country.area)} km²`],
        ['Languages', country.languages.length ? country.languages.join(', ') : 'N/A'],
        ['Currencies', country.currencies.length ? country.currencies.join(', ') : 'N/A']
    ];

    return entries.map(([label, value]) => `
        <div>
            <dt>${label}</dt>
            <dd>${value}</dd>
        </div>
    `).join('');
}

function renderCountries(countries, title) {
    resultsTitle.textContent = title;
    statCount.textContent = String(countries.length);
    statPopulation.textContent = formatNumber(countries.reduce((sum, country) => sum + Number(country.population || 0), 0));
    statArea.textContent = formatNumber(countries.reduce((max, country) => Math.max(max, Number(country.area || 0)), 0));

    if (!countries.length) {
        resultsGrid.innerHTML = '<div class="empty-state">No countries matched that request.</div>';
        return;
    }

    resultsGrid.innerHTML = '';
    countries.forEach(country => {
        const card = cardTemplate.content.cloneNode(true);
        const article = card.querySelector('.country-card');
        const flag = card.querySelector('.country-flag');
        const titleNode = card.querySelector('h3');
        const metaNode = card.querySelector('span');
        const officialNode = card.querySelector('.country-official');
        const metricsNode = card.querySelector('.country-metrics');

        article.dataset.region = country.region || '';
        flag.src = country.flag || '';
        flag.alt = country.flagAlt || `${country.name} flag`;
        titleNode.textContent = country.name;
        metaNode.textContent = country.cca3 || '';
        officialNode.textContent = country.officialName || '';
        metricsNode.innerHTML = renderMetrics(country);

        resultsGrid.appendChild(card);
    });
}

function renderComparePayload(payload) {
    const { first, second, comparison } = payload;

    compareOutput.classList.remove('empty');
    compareOutput.innerHTML = `
        <article class="compare-card">
            <h3>${first.name}</h3>
            <p>${first.capital || 'No capital listed'}</p>
            <dl>
                <div><dt>Region</dt><dd>${first.region || 'N/A'}</dd></div>
                <div><dt>Population</dt><dd>${formatNumber(first.population)}</dd></div>
                <div><dt>Area</dt><dd>${formatNumber(first.area)} km²</dd></div>
            </dl>
        </article>
        <article class="compare-card">
            <h3>${second.name}</h3>
            <p>${second.capital || 'No capital listed'}</p>
            <dl>
                <div><dt>Region</dt><dd>${second.region || 'N/A'}</dd></div>
                <div><dt>Population</dt><dd>${formatNumber(second.population)}</dd></div>
                <div><dt>Area</dt><dd>${formatNumber(second.area)} km²</dd></div>
            </dl>
        </article>
        <article class="compare-card compare-summary">
            <h3>Difference</h3>
            <dl>
                <div><dt>Population gap</dt><dd>${formatNumber(comparison.populationDifference)}</dd></div>
                <div><dt>Area gap</dt><dd>${formatNumber(comparison.areaDifference)} km²</dd></div>
            </dl>
        </article>
    `;
}

async function fetchJson(url) {
    const response = await fetch(url);
    const payload = await response.json();

    if (!response.ok) {
        throw new Error(payload.error || 'Something went wrong.');
    }

    return payload;
}

async function loadRegion(region) {
    activeRegion = region;

    Array.from(regionChips.querySelectorAll('.chip')).forEach(button => {
        button.classList.toggle('active', button.dataset.region === region);
    });

    setStatus(`Loading ${region}...`, 'loading');
    resultsTitle.textContent = `Top countries in ${region}.`;
    resultsGrid.innerHTML = '<div class="empty-state">Loading live data...</div>';

    try {
        const payload = await fetchJson(`/api/region/${encodeURIComponent(region)}`);
        renderCountries(payload.countries, `Top countries in ${region}.`);
        setStatus(`Loaded ${payload.count} countries from ${region}.`, 'success');
    } catch (error) {
        clearResults(`Could not load ${region}.`);
        resultsGrid.innerHTML = `<div class="empty-state error">${error.message}</div>`;
        setStatus(error.message, 'error');
    }
}

async function runSearch(query) {
    const trimmed = query.trim();
    if (!trimmed) {
        clearResults('Search a country to begin.');
        resultsGrid.innerHTML = '<div class="empty-state error">Enter a country name or code first.</div>';
        setStatus('Bad input: the search box was empty.', 'error');
        return;
    }

    setStatus(`Searching for ${trimmed}...`, 'loading');
    resultsTitle.textContent = `Results for ${trimmed}`;
    resultsGrid.innerHTML = '<div class="empty-state">Loading live data...</div>';

    try {
        const payload = await fetchJson(`/api/search?query=${encodeURIComponent(trimmed)}`);
        renderCountries(payload.countries, `Results for ${payload.query}`);
        setStatus(`Found ${payload.count} matching countries.`, 'success');
    } catch (error) {
        clearResults(`No match for ${trimmed}.`);
        resultsGrid.innerHTML = `<div class="empty-state error">${error.message}</div>`;
        setStatus(error.message, 'error');
    }
}

async function compareCountries(first, second) {
    const firstValue = first.trim();
    const secondValue = second.trim();

    if (!firstValue || !secondValue) {
        compareOutput.classList.add('empty');
        compareOutput.innerHTML = '<p>Enter two country names or codes to compare.</p>';
        return;
    }

    compareOutput.classList.remove('empty');
    compareOutput.innerHTML = '<p>Comparing live data...</p>';

    try {
        const payload = await fetchJson(`/api/compare?first=${encodeURIComponent(firstValue)}&second=${encodeURIComponent(secondValue)}`);
        renderComparePayload(payload);
    } catch (error) {
        compareOutput.classList.add('empty');
        compareOutput.innerHTML = `<p>${error.message}</p>`;
    }
}

searchForm.addEventListener('submit', event => {
    event.preventDefault();
    runSearch(countryInput.value);
});

regionChips.addEventListener('click', event => {
    const button = event.target.closest('.chip');
    if (!button) {
        return;
    }

    loadRegion(button.dataset.region);
});

compareForm.addEventListener('submit', event => {
    event.preventDefault();
    compareCountries(compareFirst.value, compareSecond.value);
});

loadRegion(activeRegion);
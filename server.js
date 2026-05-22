const express = require('express');
const path = require('path');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const REST_COUNTRIES_BASE = 'https://restcountries.com/v3.1';
const FETCH_TIMEOUT_MS = 8000;
const CACHE_TTL_MS = 5 * 60 * 1000;

const publicDir = path.join(__dirname, 'public');
const cache = new Map();

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(publicDir));

class ApiError extends Error {
    constructor(statusCode, message) {
        super(message);
        this.statusCode = statusCode;
    }
}

function cacheGet(key) {
    const entry = cache.get(key);
    if (!entry) {
        return null;
    }

    if (entry.expiresAt < Date.now()) {
        cache.delete(key);
        return null;
    }

    return entry.value;
}

function cacheSet(key, value) {
    cache.set(key, {
        value,
        expiresAt: Date.now() + CACHE_TTL_MS
    });
}

function cleanQuery(value) {
    return String(value || '').trim();
}

function normalizeCountry(country) {
    const currencies = country.currencies ? Object.values(country.currencies).map(entry => entry.name).filter(Boolean) : [];
    const languages = country.languages ? Object.values(country.languages).filter(Boolean) : [];

    return {
        name: country.name && country.name.common ? country.name.common : '',
        officialName: country.name && country.name.official ? country.name.official : '',
        cca2: country.cca2 || '',
        cca3: country.cca3 || '',
        region: country.region || '',
        subregion: country.subregion || '',
        capital: Array.isArray(country.capital) ? country.capital[0] || '' : (country.capital || ''),
        population: Number(country.population || 0),
        area: Number(country.area || 0),
        flag: country.flags && country.flags.svg ? country.flags.svg : (country.flags && country.flags.png ? country.flags.png : ''),
        flagAlt: country.flags && country.flags.alt ? country.flags.alt : '',
        borders: Array.isArray(country.borders) ? country.borders : [],
        languages,
        currencies,
        continents: Array.isArray(country.continents) ? country.continents : [],
        unMember: Boolean(country.unMember),
        timezones: Array.isArray(country.timezones) ? country.timezones : [],
        latlng: Array.isArray(country.latlng) ? country.latlng : [],
        maps: country.maps && country.maps.googleMaps ? country.maps.googleMaps : ''
    };
}

function compareNumber(valueA, valueB) {
    return Number(valueA || 0) - Number(valueB || 0);
}

async function requestJson(url, { timeoutMs = FETCH_TIMEOUT_MS } = {}) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
        const response = await fetch(url, { signal: controller.signal });
        const raw = await response.text();

        if (!response.ok) {
            let details = raw.trim();
            if (!details) {
                details = response.status === 404 ? 'No matching country was found.' : 'The public API returned an error.';
            }

            throw new ApiError(response.status === 404 ? 404 : 502, details);
        }

        if (!raw) {
            return null;
        }

        return JSON.parse(raw);
    } catch (error) {
        if (error.name === 'AbortError') {
            throw new ApiError(504, 'The public API timed out. Please try again.');
        }

        if (error instanceof ApiError) {
            throw error;
        }

        throw new ApiError(502, 'Unable to reach the public API right now.');
    } finally {
        clearTimeout(timeoutId);
    }
}

async function fetchCountriesByName(query) {
    const cacheKey = `search:${query.toLowerCase()}`;
    const cached = cacheGet(cacheKey);
    if (cached) {
        return cached;
    }

    const fields = 'name,cca2,cca3,capital,region,subregion,population,area,flags,borders,languages,currencies,continents,unMember,timezones,latlng,maps';
    const data = await requestJson(`${REST_COUNTRIES_BASE}/name/${encodeURIComponent(query)}?fields=${fields}`);
    const countries = Array.isArray(data) ? data.map(normalizeCountry) : [];

    cacheSet(cacheKey, countries);
    return countries;
}

async function fetchCountryByCodeOrName(input) {
    const query = cleanQuery(input);
    if (!query) {
        throw new ApiError(400, 'Country name is required.');
    }

    const cacheKey = `single:${query.toLowerCase()}`;
    const cached = cacheGet(cacheKey);
    if (cached) {
        return cached;
    }

    const fields = 'name,cca2,cca3,capital,region,subregion,population,area,flags,borders,languages,currencies,continents,unMember,timezones,latlng,maps';
    const alphaCode = query.replace(/\s+/g, '').toUpperCase();

    let payload;
    if (/^[A-Z0-9]{2,3}$/.test(alphaCode)) {
        try {
            payload = await requestJson(`${REST_COUNTRIES_BASE}/alpha/${encodeURIComponent(alphaCode)}?fields=${fields}`);
        } catch (error) {
            if (!(error instanceof ApiError) || error.statusCode !== 404) {
                throw error;
            }
        }
    }

    if (!payload) {
        const byName = await requestJson(`${REST_COUNTRIES_BASE}/name/${encodeURIComponent(query)}?fullText=true&fields=${fields}`);
        payload = Array.isArray(byName) ? byName[0] : byName;
    }

    if (!payload) {
        throw new ApiError(404, 'No matching country was found.');
    }

    const normalized = normalizeCountry(payload);
    cacheSet(cacheKey, normalized);
    return normalized;
}

function sendApiError(res, error) {
    const statusCode = error instanceof ApiError ? error.statusCode : 500;
    const message = error instanceof ApiError ? error.message : 'Unexpected server error.';
    return res.status(statusCode).json({ error: message });
}

app.get('/api/health', (req, res) => {
    res.json({ ok: true });
});

app.get('/api/search', async (req, res) => {
    try {
        const query = cleanQuery(req.query.query);

        if (!query) {
            throw new ApiError(400, 'Enter a country name or code.');
        }

        const countries = await fetchCountriesByName(query);
        if (!countries.length) {
            throw new ApiError(404, 'No matching country was found.');
        }

        countries.sort((left, right) => compareNumber(right.population, left.population));

        res.json({
            query,
            count: countries.length,
            countries
        });
    } catch (error) {
        sendApiError(res, error);
    }
});

app.get('/api/region/:region', async (req, res) => {
    try {
        const region = cleanQuery(req.params.region).toLowerCase();
        const allowedRegions = new Set(['africa', 'americas', 'asia', 'europe', 'oceania', 'polar']);

        if (!allowedRegions.has(region)) {
            throw new ApiError(400, 'Choose a valid region filter.');
        }

        const cacheKey = `region:${region}`;
        const cached = cacheGet(cacheKey);
        if (cached) {
            return res.json(cached);
        }

        const fields = 'name,cca2,cca3,capital,region,subregion,population,area,flags,borders,languages,currencies,continents,unMember,timezones,latlng,maps';
        const data = await requestJson(`${REST_COUNTRIES_BASE}/region/${encodeURIComponent(region)}?fields=${fields}`);
        const countries = Array.isArray(data) ? data.map(normalizeCountry) : [];
        countries.sort((left, right) => compareNumber(right.population, left.population));

        const payload = {
            region,
            count: countries.length,
            countries
        };

        cacheSet(cacheKey, payload);
        res.json(payload);
    } catch (error) {
        sendApiError(res, error);
    }
});

app.get('/api/compare', async (req, res) => {
    try {
        const first = cleanQuery(req.query.first);
        const second = cleanQuery(req.query.second);

        if (!first || !second) {
            throw new ApiError(400, 'Provide two country names or codes to compare.');
        }

        const [firstCountry, secondCountry] = await Promise.all([
            fetchCountryByCodeOrName(first),
            fetchCountryByCodeOrName(second)
        ]);

        res.json({
            first: firstCountry,
            second: secondCountry,
            comparison: {
                populationDifference: Math.abs(firstCountry.population - secondCountry.population),
                areaDifference: Math.abs(firstCountry.area - secondCountry.area)
            }
        });
    } catch (error) {
        sendApiError(res, error);
    }
});

app.use('/api', (req, res) => {
    res.status(404).json({ error: 'Unknown API endpoint.' });
});

app.use((req, res) => {
    res.sendFile(path.join(publicDir, 'index.html'));
});

app.listen(PORT, () => {
    console.log(`Country Atlas running on http://localhost:${PORT}`);
});
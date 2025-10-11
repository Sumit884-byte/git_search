const searchInput = document.getElementById('searchInput');
const searchResults = document.getElementById('searchResults');
const searchField = document.querySelector('.search-field');
const tokenInput = document.getElementById('tokenInput');
const tokenToggle = document.getElementById('tokenToggle');
const tokenSave = document.getElementById('tokenSave');
const tokenClear = document.getElementById('tokenClear');
const tokenStatus = document.querySelector('.token-status');
const prioritizeNewToggle = document.getElementById('prioritizeNewToggle');

const API_ENDPOINT = 'https://api.github.com/search/repositories';
const SEARCH_PER_PAGE = 20;
const MAX_PAGES = 3;
const MAX_RESULTS = 50;
const DEBOUNCE_DELAY = 400;
const MIN_KEYWORD_LENGTH = 2;
const TOKEN_STORAGE_KEY = 'github:token';
const envToken = (typeof window !== 'undefined' && window.GITHUB_TOKEN) ? window.GITHUB_TOKEN : '';

let debounceTimer = null;
let activeController = null;
let cachedToken = '';
let tokenStatusTimer = null;
let tokenStorageErrored = false;

const ESCAPE_REGEXP = /[.*+?^${}()|[\]\\]/g;
const HTML_ESCAPE_REGEXP = /[&<>"']/g;

const escapeRegExp = (value) => value.replace(ESCAPE_REGEXP, '\\$&');

const escapeHtml = (value = '') =>
    value.replace(HTML_ESCAPE_REGEXP, (match) => {
        switch (match) {
            case '&':
                return '&amp;';
            case '<':
                return '&lt;';
            case '>':
                return '&gt;';
            case '"':
                return '&quot;';
            case "'":
                return '&#39;';
            default:
                return match;
        }
    });

const formatDate = (timestamp) => {
    if (!timestamp) return '';
    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
    });
};

const highlightText = (text, keywords) => {
    if (!text) return '';
    if (!keywords.length) return escapeHtml(text);
    const safeKeywords = keywords.map(escapeRegExp).join('|');
    const regex = new RegExp(`(${safeKeywords})`, 'gi');
    return escapeHtml(text).replace(regex, '<span class="highlight">$1</span>');
};

const extractKeywords = (input) => {
    const matches = input.toLowerCase().match(/\b[\w-]{2,}\b/g);
    if (!matches) return [];
    const unique = new Set();
    matches.forEach((token) => {
        if (token.length >= MIN_KEYWORD_LENGTH) {
            unique.add(token);
        }
    });
    return Array.from(unique);
};

const setTokenStatus = (message = '', variant = 'success', persist = false) => {
    if (!tokenStatus) return;
    if (tokenStatusTimer) {
        window.clearTimeout(tokenStatusTimer);
        tokenStatusTimer = null;
    }
    if (!message) {
        tokenStatus.textContent = '';
        tokenStatus.removeAttribute('data-variant');
        return;
    }
    tokenStatus.textContent = ` ${message}`;
    if (variant === 'error') {
        tokenStatus.dataset.variant = 'error';
    } else {
        tokenStatus.removeAttribute('data-variant');
    }
    if (!persist) {
        tokenStatusTimer = window.setTimeout(() => {
            if (tokenStatus) {
                tokenStatus.textContent = '';
                tokenStatus.removeAttribute('data-variant');
            }
            tokenStatusTimer = null;
        }, 4000);
    }
};

const updateTokenVisibility = () => {
    if (!tokenInput || !tokenToggle) return;
    const isHidden = tokenInput.type !== 'text';
    tokenToggle.textContent = isHidden ? 'Show' : 'Hide';
    tokenToggle.setAttribute('aria-label', `${isHidden ? 'Show' : 'Hide'} token`);
};

const syncTokenControls = () => {
    const inputValue = tokenInput ? tokenInput.value.trim() : '';
    if (tokenSave) {
        tokenSave.disabled = !inputValue;
    }
    if (tokenClear) {
        tokenClear.disabled = !cachedToken;
    }
};

const loadTokenFromStorage = () => {
    let stored = '';
    if (!tokenStorageErrored) {
        try {
            if (typeof window !== 'undefined' && window.localStorage) {
                stored = window.localStorage.getItem(TOKEN_STORAGE_KEY) || '';
            }
        } catch (error) {
            console.warn('Token load failed', error);
            tokenStorageErrored = true;
            setTokenStatus('Storage blocked; token unavailable.', 'error', true);
        }
    }
    cachedToken = stored;
    if (tokenInput) {
        tokenInput.value = stored;
        tokenInput.dataset.hasToken = stored ? 'true' : 'false';
    }
    syncTokenControls();
    updateTokenVisibility();
};

const persistToken = (value) => {
    cachedToken = value;
    if (tokenInput) {
        tokenInput.value = value;
        tokenInput.dataset.hasToken = value ? 'true' : 'false';
    }
    if (!tokenStorageErrored) {
        try {
            if (typeof window !== 'undefined' && window.localStorage) {
                window.localStorage.setItem(TOKEN_STORAGE_KEY, value);
            }
            setTokenStatus('Token saved.');
        } catch (error) {
            console.warn('Token save failed', error);
            tokenStorageErrored = true;
            setTokenStatus('Token active for this session (storage unavailable).', 'error', true);
        }
    } else {
        setTokenStatus('Token active for this session (storage unavailable).', 'error', true);
    }
    syncTokenControls();
};

const clearStoredToken = () => {
    if (!tokenStorageErrored) {
        try {
            if (typeof window !== 'undefined' && window.localStorage) {
                window.localStorage.removeItem(TOKEN_STORAGE_KEY);
            }
        } catch (error) {
            console.warn('Token clear failed', error);
            tokenStorageErrored = true;
            cachedToken = '';
            if (tokenInput) {
                tokenInput.value = '';
                tokenInput.dataset.hasToken = 'false';
                tokenInput.type = 'password';
            }
            updateTokenVisibility();
            syncTokenControls();
            setTokenStatus('Could not clear token (storage unavailable).', 'error', true);
            return;
        }
    }
    cachedToken = '';
    if (tokenInput) {
        tokenInput.value = '';
        tokenInput.dataset.hasToken = 'false';
        tokenInput.type = 'password';
    }
    updateTokenVisibility();
    syncTokenControls();
    setTokenStatus('Token cleared.');
};

const buildHeaders = () => {
    const headers = {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
    };
    if (!cachedToken && !tokenStorageErrored) {
        try {
            if (typeof window !== 'undefined' && window.localStorage) {
                cachedToken = window.localStorage.getItem(TOKEN_STORAGE_KEY) || '';
            }
        } catch (error) {
            tokenStorageErrored = true;
        }
    }
    const token = (cachedToken || envToken || '').trim();
    if (token) {
        headers.Authorization = `Bearer ${token}`;
    }
    return headers;
};

const setSearchState = (state) => {
    if (!searchField) return;
    searchField.dataset.state = state;
};

const renderEmptyState = (message) => {
    const empty = document.createElement('div');
    empty.className = 'result-empty';
    empty.textContent = message;
    searchResults.innerHTML = '';
    searchResults.appendChild(empty);
};

const renderErrorState = (message, retryLabel = 'Retry search') => {
    const wrapper = document.createElement('div');
    wrapper.className = 'result-empty';
    wrapper.innerHTML = `
        <p>${escapeHtml(message)}</p>
        <button type="button" class="retry-button">${escapeHtml(retryLabel)}</button>
    `;
    searchResults.innerHTML = '';
    searchResults.appendChild(wrapper);

    const retryButton = wrapper.querySelector('.retry-button');
    if (retryButton) {
        retryButton.addEventListener('click', () => {
            triggerSearch(true);
        });
    }
};

const renderResults = (results, keywords) => {
    if (!results.length) {
        renderEmptyState('No repositories matched those keywords. Try adding more detail.');
        return;
    }

    const list = document.createElement('ul');
    list.className = 'result-list';

    results.forEach((repo) => {
        const listItem = document.createElement('li');
        listItem.className = 'result-item';
        listItem.innerHTML = `
            <div class="result-row">
                <a class="result-link" href="${escapeHtml(repo.url)}" target="_blank" rel="noopener noreferrer">
                    ${highlightText(repo.fullName, keywords)}
                </a>
                <div class="result-stats" aria-label="Repository metrics">
                    <span class="result-chip result-chip--stars" title="Star count">★ ${repo.stars.toLocaleString()}</span>
                    <span class="result-chip result-chip--forks" title="Fork count">⑂ ${repo.forks.toLocaleString()} forks</span>
                    ${repo.createdAt ? `<span class="result-chip result-chip--created" title="Created on">Created ${formatDate(repo.createdAt)}</span>` : ''}
                    <span class="result-chip" title="Unique keyword matches">${repo.uniqueMatches} unique keyword${repo.uniqueMatches === 1 ? '' : 's'}</span>
                </div>
            </div>
            <p class="result-description">${highlightText(repo.description || 'No description provided.', keywords)}</p>
            ${repo.matches.length ? `
                <div class="result-keywords" aria-label="Matched keywords">
                    ${repo.matches.map((match) => `<span class="keyword-pill">${escapeHtml(match)}</span>`).join('')}
                </div>
            ` : ''}
        `;
        list.appendChild(listItem);
    });

    searchResults.innerHTML = '';
    searchResults.appendChild(list);
};

const scoreRepository = (repo, keywords) => {
    const text = `${repo.name ?? ''} ${(repo.description ?? '')} ${(repo.topics ?? []).join(' ')}`.toLowerCase();
    const matches = keywords.filter((kw) => text.includes(kw));
    if (!matches.length) return null;

    const stars = Number(repo.stargazers_count ?? 0);
    const forks = Number(repo.forks_count ?? 0);
    const uniqueMatches = matches.length;
    const createdAtRaw = repo.created_at ? Date.parse(repo.created_at) : 0;
    const updatedAtRaw = repo.pushed_at ? Date.parse(repo.pushed_at) : 0;

    return {
        id: repo.id,
        fullName: repo.full_name,
        url: repo.html_url,
        stars,
        forks,
        description: repo.description,
        uniqueMatches,
        matches,
        createdAt: Number.isNaN(createdAtRaw) ? 0 : createdAtRaw,
        updatedAt: Number.isNaN(updatedAtRaw) ? 0 : updatedAtRaw,
    };
};

const sortRepositories = (repositories, prioritizeNew) => {
    return [...repositories].sort((a, b) => {
        if (b.uniqueMatches !== a.uniqueMatches) {
            return b.uniqueMatches - a.uniqueMatches;
        }

        if (prioritizeNew) {
            const bCreated = b.createdAt || 0;
            const aCreated = a.createdAt || 0;
            if (bCreated !== aCreated) {
                return bCreated - aCreated;
            }
        }

        if (b.forks !== a.forks) {
            return b.forks - a.forks;
        }

        if (b.stars !== a.stars) {
            return b.stars - a.stars;
        }

        if (prioritizeNew) {
            const bUpdated = b.updatedAt || 0;
            const aUpdated = a.updatedAt || 0;
            if (bUpdated !== aUpdated) {
                return bUpdated - aUpdated;
            }
        }

        return 0;
    });
};

const searchGitHubRepositories = async (keywords, signal, prioritizeNew) => {
    const query = keywords.map((kw) => `"${kw}"`).join(' ');
    const repositories = [];
    const sortParam = prioritizeNew ? 'updated' : 'stars';

    for (let page = 1; page <= MAX_PAGES; page += 1) {
        const params = new URLSearchParams({
            q: query,
            sort: sortParam,
            order: 'desc',
            per_page: String(SEARCH_PER_PAGE),
            page: String(page),
        });

        const response = await fetch(`${API_ENDPOINT}?${params.toString()}`, {
            headers: buildHeaders(),
            signal,
        });

        if (!response.ok) {
            const errorBody = await response.json().catch(() => ({}));
            const message = errorBody.message || `GitHub responded with status ${response.status}`;
            throw new Error(message);
        }

        const data = await response.json();
        const items = data.items ?? [];
        if (!items.length) break;

        items.forEach((item) => {
            const scored = scoreRepository(item, keywords);
            if (scored) {
                repositories.push(scored);
            }
        });

        if (repositories.length >= MAX_RESULTS) break;
    }

    const unique = new Map();
    repositories.forEach((repo) => {
        const existing = unique.get(repo.id);
        if (
            !existing
            || repo.uniqueMatches > existing.uniqueMatches
            || (
                prioritizeNew
                && repo.uniqueMatches === existing.uniqueMatches
                && (repo.createdAt || 0) > (existing.createdAt || 0)
            )
            || (repo.uniqueMatches === existing.uniqueMatches && repo.forks > existing.forks)
            || (
                repo.uniqueMatches === existing.uniqueMatches
                && repo.forks === existing.forks
                && repo.stars > existing.stars
            )
            || (
                prioritizeNew
                && repo.uniqueMatches === existing.uniqueMatches
                && repo.forks === existing.forks
                && repo.stars === existing.stars
                && (repo.updatedAt || 0) > (existing.updatedAt || 0)
            )
        ) {
            unique.set(repo.id, repo);
        }
    });

    return sortRepositories(Array.from(unique.values()), prioritizeNew);
};

const triggerSearch = (immediate = false) => {
    if (debounceTimer) {
        clearTimeout(debounceTimer);
    }
    if (immediate) {
        runSearch();
        return;
    }
    debounceTimer = setTimeout(runSearch, DEBOUNCE_DELAY);
};

const runSearch = async () => {
    if (!searchInput || !searchResults) return;

    const rawQuery = searchInput.value.trim();
    const keywords = extractKeywords(rawQuery);
    const prioritizeNew = Boolean(prioritizeNewToggle && prioritizeNewToggle.checked);

    if (!rawQuery) {
        setSearchState('idle');
        renderEmptyState('Start typing to discover GitHub repositories.');
        return;
    }

    if (!keywords.length) {
        setSearchState('ready');
        renderEmptyState('Add at least two meaningful characters to search.');
        return;
    }

    if (activeController) {
        activeController.abort();
    }

    const controller = new AbortController();
    activeController = controller;

    try {
        setSearchState('loading');
        renderEmptyState('Searching GitHub repositories...');

        const results = await searchGitHubRepositories(
            keywords,
            controller.signal,
            prioritizeNew,
        );

        if (controller.signal.aborted) return;

        setSearchState('ready');
        renderResults(results, keywords);
    } catch (error) {
        if (controller.signal.aborted) return;

        setSearchState('error');

        if (error.name === 'AbortError') {
            return;
        }

        const message = error.message.includes('rate limit')
            ? 'GitHub rate limit hit. Add a personal access token or try again shortly.'
            : `Search failed: ${error.message}`;

        renderErrorState(message);
    } finally {
        if (activeController === controller) {
            activeController = null;
        }
    }
};

const initializeTokenControls = () => {
    loadTokenFromStorage();

    if (tokenInput) {
        tokenInput.addEventListener('input', () => {
            tokenInput.dataset.hasToken = tokenInput.value.trim() ? 'true' : 'false';
            setTokenStatus('');
            syncTokenControls();
        });

        tokenInput.addEventListener('keydown', (event) => {
            if (event.key === 'Enter') {
                event.preventDefault();
                if (tokenSave && !tokenSave.disabled) {
                    tokenSave.click();
                }
            }
        });
    }

    if (tokenToggle && tokenInput) {
        tokenToggle.addEventListener('click', () => {
            tokenInput.type = tokenInput.type === 'password' ? 'text' : 'password';
            updateTokenVisibility();
        });
    }

    if (tokenSave && tokenInput) {
        tokenSave.addEventListener('click', () => {
            const value = tokenInput.value.trim();
            if (!value) {
                setTokenStatus('Enter a token before saving.', 'error');
                return;
            }
            persistToken(value);
        });
    }

    if (tokenClear) {
        tokenClear.addEventListener('click', () => {
            if (!cachedToken) {
                setTokenStatus('No saved token to clear.', 'error');
                return;
            }
            clearStoredToken();
        });
    }

    syncTokenControls();
    updateTokenVisibility();
};

initializeTokenControls();

if (searchInput && searchResults) {
    searchInput.addEventListener('input', () => triggerSearch(false));
    searchInput.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
            event.preventDefault();
            triggerSearch(true);
        }
    });
    searchInput.addEventListener('focus', () => setSearchState('active'));
    searchInput.addEventListener('blur', () => {
        if (!searchInput.value.trim()) {
            setSearchState('idle');
        }
    });

    window.addEventListener('keydown', (event) => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
            event.preventDefault();
            searchInput.focus();
            searchInput.select();
            setSearchState('active');
        }
    });

    if (prioritizeNewToggle) {
        prioritizeNewToggle.addEventListener('change', () => {
            triggerSearch(true);
        });
    }

    renderEmptyState('Start typing to discover GitHub repositories.');
    console.log('GitHub repository search ready.');
} else {
    console.error('Search input or results container is missing.');
}

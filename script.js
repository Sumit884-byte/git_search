const searchInput = document.getElementById('searchInput');
const searchResults = document.getElementById('searchResults');
const searchField = document.querySelector('.search-field');
const tokenInput = document.getElementById('tokenInput');
const tokenToggle = document.getElementById('tokenToggle');
const tokenSave = document.getElementById('tokenSave');
const tokenClear = document.getElementById('tokenClear');
const tokenStatus = document.querySelector('.token-status');
const prioritizeNewToggle = document.getElementById('prioritizeNewToggle');
const themeToggle = document.getElementById('themeToggle');
const settingsToggle = document.getElementById('settingsToggle');
const tokenSection = document.getElementById('tokenSection');
const vectorSearchToggle = document.getElementById('vectorSearchToggle');
const vectorStatus = document.getElementById('vectorStatus');
const matchCounter = document.getElementById('matchCounter');
const languageFilter = document.getElementById('languageFilter');
const techStackToggle = document.getElementById('techStackToggle');
const techStackInputContainer = document.getElementById('techStackInputContainer');



const API_ENDPOINT = 'https://api.github.com/search/repositories';
const SEARCH_PER_PAGE = 20;
const MAX_PAGES = 3;
const MAX_RESULTS = 50;
const DEBOUNCE_DELAY = 400;
const MIN_KEYWORD_LENGTH = 2;
const TOKEN_STORAGE_KEY = 'github:token';
const VECTOR_SEARCH_KEY = 'github:vectorSearch';
const envToken = (typeof window !== 'undefined' && window.GITHUB_TOKEN) ? window.GITHUB_TOKEN : '';

let debounceTimer = null;
let activeController = null;
let cachedToken = '';
let tokenStatusTimer = null;
let tokenStorageErrored = false;

// Vector Search State
let useModel = null;
let isModelLoading = false;
let isVectorSearchEnabled = false;
let embeddingCache = new Map();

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
    // Basic list of stop words to ignore in "semantic" search
    const stopWords = new Set([
        'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by',
        'is', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did',
        'can', 'could', 'should', 'would', 'will', 'shall', 'may', 'might', 'must',
        'i', 'you', 'he', 'she', 'it', 'we', 'they', 'my', 'your', 'his', 'her', 'its', 'our', 'their',
        'what', 'which', 'who', 'whom', 'whose', 'where', 'when', 'why', 'how',
        'this', 'that', 'these', 'those', 'here', 'there',
        'just', 'only', 'so', 'very', 'too', 'quite', 'really', 'search', 'find', 'show', 'me', 'looking', 'look', 'want', 'need'
    ]);

    const matches = input.toLowerCase().match(/\b[\w-]{2,}\b/g);
    if (!matches) return [];
    const unique = new Set();
    matches.forEach((token) => {
        if (!stopWords.has(token) && token.length >= MIN_KEYWORD_LENGTH) {
            unique.add(token);
        }
    });
    return Array.from(unique);
};

// ==========================================
// Vector Search Functions
// ==========================================

const setVectorStatus = (status, message = '') => {
    if (!vectorStatus) return;
    vectorStatus.className = 'vector-status';
    if (status) {
        vectorStatus.classList.add(status);
    }
    vectorStatus.textContent = message;
};

const loadVectorModel = async () => {
    if (useModel) return useModel;
    if (isModelLoading) return null;

    isModelLoading = true;
    setVectorStatus('loading', 'Loading model...');

    try {
        // Check if use (Universal Sentence Encoder) is available
        if (typeof use === 'undefined') {
            throw new Error('Universal Sentence Encoder not loaded');
        }

        useModel = await use.load();
        setVectorStatus('ready', 'Model ready');
        console.log('Universal Sentence Encoder loaded successfully');

        // Clear status after 3 seconds
        setTimeout(() => {
            if (isVectorSearchEnabled) {
                setVectorStatus('active', 'Active');
            } else {
                setVectorStatus('', '');
            }
        }, 3000);

        return useModel;
    } catch (error) {
        console.error('Failed to load USE model:', error);
        setVectorStatus('error', 'Load failed');
        isModelLoading = false;
        return null;
    } finally {
        isModelLoading = false;
    }
};

const getEmbedding = async (text) => {
    if (!useModel) return null;

    // Check cache first
    const cacheKey = text.toLowerCase().trim();
    if (embeddingCache.has(cacheKey)) {
        return embeddingCache.get(cacheKey);
    }

    try {
        const embeddings = await useModel.embed([text]);
        const embeddingArray = await embeddings.array();
        const embedding = embeddingArray[0];

        // Cache the result (limit cache size)
        if (embeddingCache.size > 500) {
            const firstKey = embeddingCache.keys().next().value;
            embeddingCache.delete(firstKey);
        }
        embeddingCache.set(cacheKey, embedding);

        // Clean up tensor
        embeddings.dispose();

        return embedding;
    } catch (error) {
        console.error('Embedding error:', error);
        return null;
    }
};

// Batch embed multiple texts at once - MUCH faster than individual embedding
const getBatchEmbeddings = async (texts) => {
    if (!useModel || !texts.length) return [];

    // Filter out cached texts and collect results
    const results = new Array(texts.length).fill(null);
    const uncachedTexts = [];
    const uncachedIndices = [];

    texts.forEach((text, index) => {
        const cacheKey = text.toLowerCase().trim();
        if (embeddingCache.has(cacheKey)) {
            results[index] = embeddingCache.get(cacheKey);
        } else {
            uncachedTexts.push(text);
            uncachedIndices.push(index);
        }
    });

    // If all cached, return immediately
    if (uncachedTexts.length === 0) {
        return results;
    }

    try {
        // Batch embed all uncached texts at once
        const embeddings = await useModel.embed(uncachedTexts);
        const embeddingArray = await embeddings.array();

        // Store results and cache them
        uncachedIndices.forEach((originalIndex, i) => {
            const embedding = embeddingArray[i];
            results[originalIndex] = embedding;

            // Cache the result
            const cacheKey = uncachedTexts[i].toLowerCase().trim();
            if (embeddingCache.size > 500) {
                const firstKey = embeddingCache.keys().next().value;
                embeddingCache.delete(firstKey);
            }
            embeddingCache.set(cacheKey, embedding);
        });

        // Clean up tensor
        embeddings.dispose();

        return results;
    } catch (error) {
        console.error('Batch embedding error:', error);
        return results;
    }
};

const cosineSimilarity = (vecA, vecB) => {
    if (!vecA || !vecB || vecA.length !== vecB.length) return 0;

    let dotProduct = 0;
    let normA = 0;
    let normB = 0;

    for (let i = 0; i < vecA.length; i++) {
        dotProduct += vecA[i] * vecB[i];
        normA += vecA[i] * vecA[i];
        normB += vecB[i] * vecB[i];
    }

    normA = Math.sqrt(normA);
    normB = Math.sqrt(normB);

    if (normA === 0 || normB === 0) return 0;
    return dotProduct / (normA * normB);
};

// Add semantic scores to repositories in batch - FAST
const addSemanticScoresToResults = async (repositories, queryEmbedding) => {
    if (!queryEmbedding || !repositories.length) return repositories;

    // Prepare texts for batch embedding
    const texts = repositories.map(repo =>
        `${repo.fullName || ''} ${repo.description || ''}`
    );

    // Get all embeddings in one batch call
    const repoEmbeddings = await getBatchEmbeddings(texts);

    // Calculate similarity scores
    return repositories.map((repo, index) => {
        const repoEmbedding = repoEmbeddings[index];
        const semanticScore = repoEmbedding
            ? cosineSimilarity(queryEmbedding, repoEmbedding)
            : 0;
        return { ...repo, semanticScore };
    });
};

const initializeVectorSearch = () => {
    // Load vector search preference from storage
    try {
        const saved = localStorage.getItem(VECTOR_SEARCH_KEY);
        if (saved === 'true') {
            isVectorSearchEnabled = true;
            if (vectorSearchToggle) {
                vectorSearchToggle.checked = true;
            }
            // Load model in background
            loadVectorModel();
        }
    } catch (e) {
        console.warn('Could not load vector search preference');
    }

    if (vectorSearchToggle) {
        vectorSearchToggle.addEventListener('change', async () => {
            isVectorSearchEnabled = vectorSearchToggle.checked;

            // Update search field indicator
            if (searchField) {
                searchField.dataset.vector = isVectorSearchEnabled ? 'active' : '';
            }

            // Save preference
            try {
                localStorage.setItem(VECTOR_SEARCH_KEY, isVectorSearchEnabled ? 'true' : 'false');
            } catch (e) {
                console.warn('Could not save vector search preference');
            }

            if (isVectorSearchEnabled) {
                await loadVectorModel();
                if (useModel) {
                    setVectorStatus('active', 'Active');
                }
            } else {
                setVectorStatus('', '');
            }

            // Re-run search with new settings
            triggerSearch(true);
        });
    }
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
    const isVisible = tokenInput.type === 'text';
    tokenToggle.setAttribute('data-visible', isVisible ? 'true' : 'false');
    tokenToggle.setAttribute('aria-label', `${isVisible ? 'Hide' : 'Show'} token`);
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

// Update the match counter in the header
const updateMatchCounter = (results, totalKeywords = 0) => {
    if (!matchCounter) return;

    if (!results || !results.length) {
        matchCounter.classList.remove('visible', 'has-perfect');
        matchCounter.innerHTML = '';
        return;
    }

    const totalResults = results.length;

    // Count perfect matches with stricter criteria:
    // - Semantic: 75%+ similarity score (only meaningful with vector search)
    // - Keywords: ALL keywords matched AND query has 3+ keywords (more meaningful)
    const perfectMatches = results.filter(repo => {
        // High semantic match (75%+) - only counts if actually using vector search
        const hasHighSemantic = isVectorSearchEnabled && repo.semanticScore && repo.semanticScore >= 0.75;

        // All keywords matched, but only significant if 3+ keywords
        const hasAllKeywords = totalKeywords >= 3 && repo.uniqueMatches >= totalKeywords;

        return hasHighSemantic || hasAllKeywords;
    }).length;

    matchCounter.classList.add('visible');

    if (perfectMatches > 0 && perfectMatches < totalResults) {
        matchCounter.classList.add('has-perfect');
        matchCounter.innerHTML = `
            <span class="count">🎯 ${perfectMatches}</span>
            <span>perfect</span>
            <span style="opacity: 0.6">/ ${totalResults} found</span>
        `;
    } else {
        matchCounter.classList.remove('has-perfect');
        matchCounter.innerHTML = `
            <span class="count">📦 ${totalResults}</span>
            <span>repos found</span>
        `;
    }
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

const getLanguageIcon = (language) => {
    if (!language) return '💻';
    const lang = language.toLowerCase();
    const iconMap = {
        'javascript': 'javascript',
        'js': 'javascript',
        'typescript': 'typescript',
        'ts': 'typescript',
        'python': 'python',
        'java': 'java',
        'go': 'go',
        'golang': 'go',
        'rust': 'rust',
        'c++': 'cplusplus',
        'cpp': 'cplusplus',
        'c#': 'csharp',
        'cs': 'csharp',
        'c': 'c',
        'ruby': 'ruby',
        'php': 'php',
        'swift': 'swift',
        'kotlin': 'kotlin',
        'dart': 'dart',
        'shell': 'bash',
        'bash': 'bash',
        'html': 'html5',
        'css': 'css3',
        'scala': 'scala',
        'elixir': 'elixir',
        'haskell': 'haskell',
        'lua': 'lua',
        'perl': 'perl',
        'r': 'r',
        'vue': 'vuedotjs',
        'react': 'react',
        'svelte': 'svelte',
        'angular': 'angular',
        'docker': 'docker',
        'kubernetes': 'kubernetes',
        'node': 'nodedotjs',
        'nodejs': 'nodedotjs',
        'nextjs': 'nextdotjs',
        'vite': 'vite',
        'tailwind': 'tailwindcss',
    };

    const slug = iconMap[lang];
    if (slug) {
        return `<img src="https://cdn.simpleicons.org/${slug}/000000" class="lang-icon light-mode-icon" alt="${language}"><img src="https://cdn.simpleicons.org/${slug}/ffffff" class="lang-icon dark-mode-icon" alt="${language}">`;
    }
    return '💻';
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
        listItem.dataset.url = repo.url;
        listItem.style.cursor = 'pointer';

        // Determine similarity badge class
        let similarityBadge = '';
        if (repo.semanticScore && repo.semanticScore > 0) {
            const percentage = Math.round(repo.semanticScore * 100);
            let similarityClass = 'result-chip--similarity';
            if (percentage >= 60) similarityClass += ' high';
            else if (percentage >= 40) similarityClass += ' medium';
            similarityBadge = `<span class="result-chip ${similarityClass}" title="Semantic similarity score">🧠 ${percentage}% match</span>`;
        }

        const langIcon = getLanguageIcon(repo.language);
        const displayIcon = langIcon.includes('<img') ? langIcon : `<span style="font-size:1.1em">${langIcon}</span>`;

        listItem.innerHTML = `
            <div class="result-row">
                <span class="result-link">
                    ${highlightText(repo.fullName, keywords)}
                </span>
                <div class="result-stats" aria-label="Repository metrics">
                    ${similarityBadge}
                    <span class="result-chip result-chip--stars" title="Star count">★ ${repo.stars.toLocaleString()}</span>
                    <span class="result-chip result-chip--forks" title="Fork count">⑁ ${repo.forks.toLocaleString()} forks</span>
                    <span class="result-chip result-chip--language" title="Primary Language">${displayIcon} ${escapeHtml(repo.language || 'Code')}</span>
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

        listItem.addEventListener('click', () => {
            window.open(repo.url, '_blank', 'noopener,noreferrer');
        });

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
        language: repo.language,
        createdAt: Number.isNaN(createdAtRaw) ? 0 : createdAtRaw,
        updatedAt: Number.isNaN(updatedAtRaw) ? 0 : updatedAtRaw,
    };
};

const sortRepositories = (repositories, prioritizeNew, useVectorSearch = false, techStack = '') => {
    const stackFilter = techStack.toLowerCase().split(',').map(s => s.trim()).filter(Boolean);

    return [...repositories].sort((a, b) => {
        // Strict prioritization for tech stack if filter is active
        if (stackFilter.length > 0) {
            const getStackMatchCount = (repo) => {
                const text = `${repo.language || ''} ${repo.fullName || ''} ${repo.description || ''}`.toLowerCase();
                return stackFilter.filter(s => text.includes(s)).length;
            };
            const aMatches = getStackMatchCount(a);
            const bMatches = getStackMatchCount(b);
            if (bMatches !== aMatches) return bMatches - aMatches;
        }

        // If vector search is enabled, prioritize semantic score
        if (useVectorSearch) {
            const aScore = a.semanticScore || 0;
            const bScore = b.semanticScore || 0;
            const aComposite = (aScore * 0.6) + ((a.uniqueMatches / 10) * 0.4);
            const bComposite = (bScore * 0.6) + ((b.uniqueMatches / 10) * 0.4);
            if (Math.abs(bComposite - aComposite) > 0.05) return bComposite - aComposite;
        } else {
            if (b.uniqueMatches !== a.uniqueMatches) return b.uniqueMatches - a.uniqueMatches;
        }

        if (prioritizeNew) {
            const bCreated = b.createdAt || 0;
            const aCreated = a.createdAt || 0;
            if (bCreated !== aCreated) return bCreated - aCreated;
        }

        if (b.forks !== a.forks) return b.forks - a.forks;
        if (b.stars !== a.stars) return b.stars - a.stars;

        if (prioritizeNew) {
            const bUpdated = b.updatedAt || 0;
            const aUpdated = a.updatedAt || 0;
            if (bUpdated !== aUpdated) return bUpdated - aUpdated;
        }

        return 0;
    });
};


const searchGitHubRepositories = async (keywords, signal, prioritizeNew, rawQuery = '', language = '') => {
    let query = keywords.map((kw) => `"${kw}"`).join(' ');

    // Add tech stack/language filter if specified
    if (language) {
        const stacks = language.split(',').map(s => s.trim().toLowerCase()).filter(s => s.length > 0);

        const knownLanguages = [
            'javascript', 'typescript', 'python', 'java', 'go', 'rust',
            'c', 'c++', 'cpp', 'c#', 'csharp', 'ruby', 'php', 'swift',
            'kotlin', 'dart', 'shell', 'html', 'css', 'scala', 'elixir',
            'haskell', 'lua', 'perl', 'r', 'julia', 'objective-c', 'visual basic'
        ];

        stacks.forEach(stack => {
            if (knownLanguages.includes(stack)) {
                let langParam = stack;
                if (stack === 'cpp') langParam = 'c++';
                if (stack === 'csharp') langParam = 'c#';
                query += ` language:"${langParam}"`;
            } else {
                // If not a known language, filter by topic (e.g. 'react', 'django')
                query += ` topic:"${stack}"`;
            }
        });
    }

    const repositories = [];
    const sortParam = prioritizeNew ? 'updated' : 'stars';

    // Fetch repositories using keyword search (fast)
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

        // Fast keyword scoring (no vector search here)
        for (const item of items) {
            const scored = scoreRepository(item, keywords);
            if (scored) {
                repositories.push(scored);
            }
        }

        if (repositories.length >= MAX_RESULTS) break;
    }

    // Deduplicate
    const unique = new Map();
    repositories.forEach((repo) => {
        const existing = unique.get(repo.id);
        if (
            !existing
            || repo.uniqueMatches > existing.uniqueMatches
            || (repo.uniqueMatches === existing.uniqueMatches && repo.forks > existing.forks)
            || (
                repo.uniqueMatches === existing.uniqueMatches
                && repo.forks === existing.forks
                && repo.stars > existing.stars
            )
        ) {
            unique.set(repo.id, repo);
        }
    });

    let results = Array.from(unique.values());

    // Apply semantic scores in ONE batch (fast!) - only if vector search is enabled
    if (isVectorSearchEnabled && useModel && rawQuery) {
        try {
            const queryEmbedding = await getEmbedding(rawQuery);
            if (queryEmbedding) {
                // Add semantic scores to all results in one batch call
                results = await addSemanticScoresToResults(results, queryEmbedding);
            }
        } catch (e) {
            console.warn('Semantic scoring failed:', e);
        }
    }

    return sortRepositories(results, prioritizeNew, isVectorSearchEnabled, language);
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
    const techStackEnabled = Boolean(techStackToggle && techStackToggle.checked);
    const language = (techStackEnabled && languageFilter) ? languageFilter.value : '';

    if (!rawQuery) {
        setSearchState('idle');
        updateMatchCounter(null);
        renderEmptyState('Start typing to discover GitHub repositories.');
        return;
    }

    if (!keywords.length) {
        setSearchState('ready');
        updateMatchCounter(null);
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
        const loadingMessage = isVectorSearchEnabled
            ? 'Searching with semantic understanding...'
            : 'Searching GitHub repositories...';
        renderEmptyState(loadingMessage);

        const results = await searchGitHubRepositories(
            keywords,
            controller.signal,
            prioritizeNew,
            rawQuery,
            language
        );

        if (controller.signal.aborted) return;

        setSearchState('ready');
        updateMatchCounter(results, keywords.length);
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
initializeVectorSearch();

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

    // Initialize filter logic
    if (techStackToggle && languageFilter && techStackInputContainer) {
        // Load toggle state
        const savedToggle = localStorage.getItem('techStackEnabled');
        if (savedToggle === 'true') {
            techStackToggle.checked = true;
            techStackInputContainer.style.display = 'block';
        } else {
            techStackToggle.checked = false;
            techStackInputContainer.style.display = 'none';
        }

        // Load saved tech stack text
        const savedStack = localStorage.getItem('techStack') || localStorage.getItem('languageFilter');
        if (savedStack) {
            languageFilter.value = savedStack;
        }

        // Toggle listener
        techStackToggle.addEventListener('change', () => {
            const isChecked = techStackToggle.checked;
            localStorage.setItem('techStackEnabled', isChecked);
            techStackInputContainer.style.display = isChecked ? 'block' : 'none';
            // Focus input if enabled
            if (isChecked) {
                languageFilter.focus();
            }
            triggerSearch(true);
        });

        // Input listeners
        const handleUpdate = () => {
            localStorage.setItem('techStack', languageFilter.value);
            localStorage.removeItem('languageFilter'); // Cleanup migration
            if (techStackToggle.checked) {
                triggerSearch(true);
            }
        };

        languageFilter.addEventListener('change', handleUpdate);
        languageFilter.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                languageFilter.blur();
            }
        });
    }

    renderEmptyState('Start typing to discover GitHub repositories.');
    console.log('GitHub repository search ready.');
} else {
    console.error('Search input or results container is missing.');
}

const initializeTheme = () => {
    if (!themeToggle) return;

    const savedTheme = localStorage.getItem('theme');
    const systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches;

    if (savedTheme === 'dark' || (!savedTheme && systemDark)) {
        document.documentElement.classList.add('dark');
        themeToggle.title = 'Switch to light mode';
    } else {
        themeToggle.title = 'Switch to dark mode';
    }

    themeToggle.addEventListener('click', () => {
        document.documentElement.classList.toggle('dark');
        const isDark = document.documentElement.classList.contains('dark');
        localStorage.setItem('theme', isDark ? 'dark' : 'light');
        themeToggle.title = isDark ? 'Switch to light mode' : 'Switch to dark mode';
    });
};

initializeTheme();

if (settingsToggle && tokenSection) {
    settingsToggle.addEventListener('click', () => {
        tokenSection.classList.toggle('visible');
    });
}



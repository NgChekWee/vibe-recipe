'use strict';

(() => {
  const API_ENDPOINT = '/api/recipes';
  const PAGE_SIZE = 12;
  const FAVORITES_STORAGE_KEY = 'vibe_recipe_favorites_v1';

  const state = {
    view: 'discover', // 'discover' | 'saved'
    mode: 'query', // 'query' | 'ingredients'
    results: [],
    totalResults: 0,
    offset: 0,
    lastParams: null,
    isLoading: false,
    favorites: loadFavorites(),
    lastFocusedElement: null,
    activeModalRecipeId: null,
    modalRequestId: 0,
  };

  // DOM references
  const els = {
    brandLink: document.getElementById('brandLink'),
    discoverTab: document.getElementById('discoverTab'),
    savedTab: document.getElementById('savedTab'),
    savedCount: document.getElementById('savedCount'),

    searchForm: document.getElementById('searchForm'),
    modeButtons: document.querySelectorAll('.mode-btn'),
    searchLabel: document.getElementById('searchLabel'),
    searchInput: document.getElementById('searchInput'),
    searchBtn: document.getElementById('searchBtn'),
    cuisineSelect: document.getElementById('cuisineSelect'),
    dietSelect: document.getElementById('dietSelect'),
    timeSelect: document.getElementById('timeSelect'),
    resetBtn: document.getElementById('resetBtn'),
    chips: document.querySelectorAll('.chip'),

    errorBanner: document.getElementById('errorBanner'),
    errorText: document.getElementById('errorText'),
    errorDismiss: document.getElementById('errorDismiss'),

    resultsMeta: document.getElementById('resultsMeta'),
    resultsHeading: document.getElementById('resultsHeading'),
    resultsCount: document.getElementById('resultsCount'),
    recipeGrid: document.getElementById('recipeGrid'),
    emptyState: document.getElementById('emptyState'),
    emptyTitle: document.getElementById('emptyTitle'),
    emptyBody: document.getElementById('emptyBody'),
    loadMoreWrap: document.getElementById('loadMoreWrap'),
    loadMoreBtn: document.getElementById('loadMoreBtn'),

    recipeModal: document.getElementById('recipeModal'),
    modalClose: document.getElementById('modalClose'),
    modalBody: document.getElementById('modalBody'),
  };

  /* --------------------------------------------------------------------------
     Utilities & Safe DOM Helpers
     -------------------------------------------------------------------------- */

  function isSafeHttpUrl(value) {
    if (typeof value !== 'string' || !value.trim()) return false;
    try {
      const parsed = new URL(value);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      return false;
    }
  }

  function stripHtmlToText(html) {
    if (!html || typeof html !== 'string') return '';
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    return (doc.body.textContent || '').replace(/\s+/g, ' ').trim();
  }

  function createSvgElement(viewBox, width, height, paths, extraClass = '') {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', viewBox);
    svg.setAttribute('width', String(width));
    svg.setAttribute('height', String(height));
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.9');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    if (extraClass) svg.setAttribute('class', extraClass);

    paths.forEach((d) => {
      const path = document.createElementNS(ns, 'path');
      path.setAttribute('d', d);
      svg.appendChild(path);
    });
    return svg;
  }

  function createHeartIcon(size = 18) {
    return createSvgElement(
      '0 0 24 24',
      size,
      size,
      ['M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z']
    );
  }

  function createClockIcon(size = 15) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = createSvgElement('0 0 24 24', size, size, ['M12 7v5l3 2']);
    const circle = document.createElementNS(ns, 'circle');
    circle.setAttribute('cx', '12');
    circle.setAttribute('cy', '12');
    circle.setAttribute('r', '9');
    svg.appendChild(circle);
    return svg;
  }

  function createUsersIcon(size = 15) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = createSvgElement('0 0 24 24', size, size, [
      'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2',
      'M22 21v-2a4 4 0 0 0-3-3.87',
      'M16 3.13a4 4 0 0 1 0 7.75',
    ]);
    const circle = document.createElementNS(ns, 'circle');
    circle.setAttribute('cx', '9');
    circle.setAttribute('cy', '7');
    circle.setAttribute('r', '4');
    svg.appendChild(circle);
    return svg;
  }

  function createFallbackImageBox(size = 36) {
    const box = document.createElement('div');
    box.className = 'card-image-fallback';
    box.appendChild(
      createSvgElement('0 0 24 24', size, size, [
        'M4 11h16a1 1 0 0 1 1 1 8 8 0 0 1-8 8h-2a8 8 0 0 1-8-8 1 1 0 0 1 1-1Z',
        'M8 7c0-1 .8-1.5.8-2.5S8 3 8 3',
        'M12 7c0-1 .8-1.5.8-2.5S12 3 12 3',
        'M16 7c0-1 .8-1.5.8-2.5S16 3 16 3',
      ])
    );
    return box;
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (typeof text === 'string') node.textContent = text;
    return node;
  }

  /* --------------------------------------------------------------------------
     Favorites (localStorage)
     -------------------------------------------------------------------------- */

  function loadFavorites() {
    try {
      const raw = localStorage.getItem(FAVORITES_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveFavorites() {
    try {
      localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(state.favorites));
    } catch {
      // Ignore storage quota or privacy-mode errors gracefully
    }
    updateSavedBadge();
  }

  function updateSavedBadge() {
    els.savedCount.textContent = String(state.favorites.length);
  }

  function isFavorite(id) {
    return state.favorites.some((item) => Number(item.id) === Number(id));
  }

  function toggleFavorite(recipe) {
    const id = Number(recipe.id);
    if (!Number.isFinite(id)) return false;

    const index = state.favorites.findIndex((item) => Number(item.id) === id);
    let saved = false;

    if (index >= 0) {
      state.favorites.splice(index, 1);
      saved = false;
    } else {
      state.favorites.unshift({
        id,
        title: recipe.title || 'Untitled Recipe',
        image: recipe.image || '',
        readyInMinutes: recipe.readyInMinutes ?? null,
        servings: recipe.servings ?? null,
        diets: Array.isArray(recipe.diets) ? recipe.diets.slice(0, 4) : [],
        cuisines: Array.isArray(recipe.cuisines) ? recipe.cuisines.slice(0, 2) : [],
      });
      saved = true;
    }

    saveFavorites();
    syncFavoriteButtons(id, saved);

    if (state.view === 'saved') {
      renderSavedView();
    }
    return saved;
  }

  function syncFavoriteButtons(id, saved) {
    document.querySelectorAll(`[data-fav-id="${CSS.escape(String(id))}"]`).forEach((btn) => {
      btn.classList.toggle('is-saved', saved);
      btn.setAttribute('aria-pressed', String(saved));
      if (btn.classList.contains('modal-fav-btn')) {
        btn.setAttribute('aria-label', saved ? 'Remove from saved recipes' : 'Save recipe');
        const label = btn.querySelector('.modal-fav-label');
        if (label) label.textContent = saved ? 'Saved' : 'Save recipe';
      } else {
        btn.setAttribute('aria-label', saved ? 'Remove from saved recipes' : 'Save recipe');
      }
    });
  }

  /* --------------------------------------------------------------------------
     UI State Helpers
     -------------------------------------------------------------------------- */

  function showError(message) {
    els.errorText.textContent = message;
    els.errorBanner.hidden = false;
  }

  function hideError() {
    els.errorBanner.hidden = true;
    els.errorText.textContent = '';
  }

  function updateResetVisibility() {
    const hasInput =
      els.searchInput.value.trim() !== '' ||
      els.cuisineSelect.value !== '' ||
      els.dietSelect.value !== '' ||
      els.timeSelect.value !== '';
    els.resetBtn.hidden = !hasInput;
  }

  function setMode(mode) {
    state.mode = mode === 'ingredients' ? 'ingredients' : 'query';
    els.modeButtons.forEach((btn) => {
      const active = btn.dataset.mode === state.mode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    if (state.mode === 'ingredients') {
      els.searchLabel.textContent = 'Search by ingredients (comma-separated)';
      els.searchInput.placeholder = 'e.g. chicken, garlic, lemon, spinach';
    } else {
      els.searchLabel.textContent = 'Search for a recipe';
      els.searchInput.placeholder = 'Try pasta, ramen, roasted vegetables...';
    }
  }

  function setView(view) {
    state.view = view === 'saved' ? 'saved' : 'discover';
    const isDiscover = state.view === 'discover';

    els.discoverTab.classList.toggle('is-active', isDiscover);
    els.discoverTab.setAttribute('aria-pressed', String(isDiscover));
    els.savedTab.classList.toggle('is-active', !isDiscover);
    els.savedTab.setAttribute('aria-pressed', String(!isDiscover));

    hideError();

    if (isDiscover) {
      if (state.results.length > 0) {
        renderSearchResults(state.results, state.totalResults, false);
      } else if (state.lastParams) {
        showEmptyState(
          'No matching recipes found',
          'Try broader keywords, fewer ingredients, or relax one of your filters.'
        );
      } else {
        showEmptyState(
          'Ready when you are',
          'Search by dish, list a few ingredients from your kitchen, or pick a popular idea above to get started.'
        );
      }
    } else {
      renderSavedView();
    }
  }

  function showEmptyState(title, body) {
    els.recipeGrid.textContent = '';
    els.resultsMeta.hidden = true;
    els.loadMoreWrap.hidden = true;
    els.emptyTitle.textContent = title;
    els.emptyBody.textContent = body;
    els.emptyState.hidden = false;
  }

  function renderSkeletons(count = 8) {
    els.emptyState.hidden = true;
    els.loadMoreWrap.hidden = true;
    els.recipeGrid.textContent = '';

    const frag = document.createDocumentFragment();
    for (let i = 0; i < count; i += 1) {
      const card = el('div', 'skeleton-card');
      card.setAttribute('aria-hidden', 'true');
      const media = el('div', 'skeleton-block skeleton-media');
      const body = el('div', 'skeleton-body');
      body.appendChild(el('div', 'skeleton-block skeleton-line w-85'));
      body.appendChild(el('div', 'skeleton-block skeleton-line w-55'));
      body.appendChild(el('div', 'skeleton-block skeleton-line w-40'));
      card.append(media, body);
      frag.appendChild(card);
    }
    els.recipeGrid.appendChild(frag);
  }

  /* --------------------------------------------------------------------------
     Card & Grid Rendering
     -------------------------------------------------------------------------- */

  function createRecipeCard(recipe) {
    const card = el('article', 'recipe-card');
    const saved = isFavorite(recipe.id);

    const media = el('div', 'card-media');
    if (isSafeHttpUrl(recipe.image)) {
      const img = document.createElement('img');
      img.className = 'card-image';
      img.src = recipe.image;
      img.alt = recipe.title || 'Recipe photo';
      img.loading = 'lazy';
      img.decoding = 'async';
      img.addEventListener('error', () => {
        img.replaceWith(createFallbackImageBox());
      });
      media.appendChild(img);
    } else {
      media.appendChild(createFallbackImageBox());
    }

    const favBtn = el('button', `fav-btn${saved ? ' is-saved' : ''}`);
    favBtn.type = 'button';
    favBtn.dataset.favId = String(recipe.id);
    favBtn.setAttribute('aria-pressed', String(saved));
    favBtn.setAttribute('aria-label', saved ? 'Remove from saved recipes' : 'Save recipe');
    favBtn.appendChild(createHeartIcon(18));
    favBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      toggleFavorite(recipe);
    });
    media.appendChild(favBtn);

    const openBtn = el('button', 'card-open-btn');
    openBtn.type = 'button';
    openBtn.addEventListener('click', () => openRecipeModal(recipe.id));

    const title = el('h3', 'card-title', recipe.title || 'Untitled Recipe');
    openBtn.appendChild(title);

    if (recipe.readyInMinutes || recipe.servings) {
      const meta = el('div', 'card-meta');
      if (recipe.readyInMinutes) {
        const time = el('span', 'meta-item');
        time.append(createClockIcon(15), el('span', '', `${recipe.readyInMinutes} min`));
        meta.appendChild(time);
      }
      if (recipe.servings) {
        const servings = el('span', 'meta-item');
        servings.append(createUsersIcon(15), el('span', '', `${recipe.servings} servings`));
        meta.appendChild(servings);
      }
      openBtn.appendChild(meta);
    }

    const tags = [];
    if (Array.isArray(recipe.diets)) {
      recipe.diets.slice(0, 2).forEach((d) => tags.push({ label: d, cuisine: false }));
    }
    if (tags.length < 2 && Array.isArray(recipe.cuisines)) {
      recipe.cuisines.slice(0, 2 - tags.length).forEach((c) => tags.push({ label: c, cuisine: true }));
    }

    if (tags.length > 0) {
      const tagList = el('div', 'tag-list');
      tags.forEach(({ label, cuisine }) => {
        tagList.appendChild(el('span', `tag${cuisine ? ' tag-cuisine' : ''}`, label));
      });
      openBtn.appendChild(tagList);
    }

    card.append(media, openBtn);
    return card;
  }

  function renderSearchResults(recipes, totalResults, append = false) {
    if (!append) {
      els.recipeGrid.textContent = '';
    }

    if (recipes.length === 0 && !append) {
      showEmptyState(
        'No matching recipes found',
        'Try broader keywords, fewer ingredients, or relax one of your filters.'
      );
      return;
    }

    els.emptyState.hidden = true;
    els.resultsMeta.hidden = false;

    const label = buildHeadingLabel(state.lastParams);
    els.resultsHeading.textContent = label;
    els.resultsCount.textContent =
      totalResults > 0
        ? `Showing ${state.results.length} of ${totalResults.toLocaleString()}`
        : `${state.results.length} recipes`;

    const frag = document.createDocumentFragment();
    recipes.forEach((recipe) => frag.appendChild(createRecipeCard(recipe)));
    els.recipeGrid.appendChild(frag);

    const hasMore = state.results.length < totalResults;
    els.loadMoreWrap.hidden = !hasMore;
  }

  function renderSavedView() {
    els.loadMoreWrap.hidden = true;

    if (state.favorites.length === 0) {
      showEmptyState(
        'No saved recipes yet',
        'Tap the heart icon on any recipe to bookmark it here for quick access next time you cook.'
      );
      return;
    }

    els.emptyState.hidden = true;
    els.resultsMeta.hidden = false;
    els.resultsHeading.textContent = 'Saved recipes';
    els.resultsCount.textContent = `${state.favorites.length} ${state.favorites.length === 1 ? 'recipe' : 'recipes'}`;

    els.recipeGrid.textContent = '';
    const frag = document.createDocumentFragment();
    state.favorites.forEach((recipe) => frag.appendChild(createRecipeCard(recipe)));
    els.recipeGrid.appendChild(frag);
  }

  function buildHeadingLabel(params) {
    if (!params) return 'Recipes';
    if (params.query) return `Results for “${params.query}”`;
    if (params.includeIngredients) return `With ${params.includeIngredients}`;
    const parts = [];
    if (params.diet) parts.push(capitalize(params.diet));
    if (params.cuisine) parts.push(capitalize(params.cuisine));
    if (params.maxReadyTime) parts.push(`under ${params.maxReadyTime} min`);
    return parts.length > 0 ? `${parts.join(' · ')} recipes` : 'Recipes';
  }

  function capitalize(text) {
    return text.replace(/\b\w/g, (ch) => ch.toUpperCase());
  }

  /* --------------------------------------------------------------------------
     API Fetching
     -------------------------------------------------------------------------- */

  function collectSearchParams() {
    const text = els.searchInput.value.trim();
    const params = {
      query: state.mode === 'query' ? text : '',
      includeIngredients: state.mode === 'ingredients' ? text : '',
      cuisine: els.cuisineSelect.value,
      diet: els.dietSelect.value,
      maxReadyTime: els.timeSelect.value,
    };
    return params;
  }

  function hasAnySearchCriteria(params) {
    return Boolean(
      params.query ||
        params.includeIngredients ||
        params.cuisine ||
        params.diet ||
        params.maxReadyTime
    );
  }

  async function runSearch({ append = false } = {}) {
    if (state.isLoading) return;

    const params = append && state.lastParams ? state.lastParams : collectSearchParams();
    if (!hasAnySearchCriteria(params)) {
      showError('Enter a dish, some ingredients, or choose at least one filter to search.');
      els.searchInput.focus();
      return;
    }

    hideError();
    setView('discover');
    state.isLoading = true;
    els.searchBtn.disabled = true;
    els.loadMoreBtn.disabled = true;

    const nextOffset = append ? state.offset + PAGE_SIZE : 0;
    if (!append) {
      state.lastParams = params;
      state.offset = 0;
      state.results = [];
      state.totalResults = 0;
      renderSkeletons(8);
    }

    const urlParams = new URLSearchParams();
    if (params.query) urlParams.set('query', params.query);
    if (params.includeIngredients) urlParams.set('includeIngredients', params.includeIngredients);
    if (params.cuisine) urlParams.set('cuisine', params.cuisine);
    if (params.diet) urlParams.set('diet', params.diet);
    if (params.maxReadyTime) urlParams.set('maxReadyTime', params.maxReadyTime);
    urlParams.set('number', String(PAGE_SIZE));
    urlParams.set('offset', String(nextOffset));

    try {
      const response = await fetch(`${API_ENDPOINT}?${urlParams.toString()}`);
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.error || 'Could not load recipes right now. Please try again.');
      }

      const incoming = Array.isArray(data.results) ? data.results : [];
      state.offset = nextOffset;
      state.totalResults = Number.isFinite(data.totalResults) ? data.totalResults : incoming.length;
      state.results = append ? state.results.concat(incoming) : incoming;

      renderSearchResults(incoming, state.totalResults, append);
    } catch (err) {
      if (!append) {
        showEmptyState(
          'Unable to load recipes',
          'Check your connection or API configuration, then try searching again.'
        );
      }
      showError(err.message || 'Something went wrong while fetching recipes.');
    } finally {
      state.isLoading = false;
      els.searchBtn.disabled = false;
      els.loadMoreBtn.disabled = false;
    }
  }

  /* --------------------------------------------------------------------------
     Recipe Detail Modal
     -------------------------------------------------------------------------- */

  function getFocusableModalElements() {
    return Array.from(
      els.recipeModal.querySelectorAll(
        'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    );
  }

  async function openRecipeModal(recipeId) {
    const id = Number(recipeId);
    if (!Number.isFinite(id) || id <= 0) return;

    state.lastFocusedElement = document.activeElement;
    state.activeModalRecipeId = id;
    const requestToken = ++state.modalRequestId;

    els.modalBody.textContent = '';
    const loading = el('div', 'modal-loading');
    loading.append(el('div', 'spinner'), el('p', '', 'Fetching full recipe…'));
    els.modalBody.appendChild(loading);

    els.recipeModal.hidden = false;
    document.body.classList.add('modal-open');
    els.modalClose.focus();

    try {
      const response = await fetch(`${API_ENDPOINT}?id=${encodeURIComponent(String(id))}`);
      const data = await response.json().catch(() => ({}));

      // Ignore stale responses if the user closed or switched recipes
      if (requestToken !== state.modalRequestId) return;

      if (!response.ok) {
        throw new Error(data.error || 'Could not load recipe details.');
      }

      renderModalContent(data);
    } catch (err) {
      if (requestToken !== state.modalRequestId) return;
      renderModalError(err.message || 'Could not load recipe details.', id);
    }
  }

  function renderModalError(message, id) {
    els.modalBody.textContent = '';
    const box = el('div', 'modal-error');
    const title = el('h3', '', 'Couldn’t open this recipe');
    title.id = 'modalTitle';
    const body = el('p', '', message);
    const retryBtn = el('button', 'btn btn-secondary', 'Try again');
    retryBtn.type = 'button';
    retryBtn.addEventListener('click', () => openRecipeModal(id));
    box.append(title, body, retryBtn);
    els.modalBody.appendChild(box);
  }

  function renderModalContent(recipe) {
    els.modalBody.textContent = '';

    // Hero image
    const hero = el('div', 'modal-hero');
    if (isSafeHttpUrl(recipe.image)) {
      const img = document.createElement('img');
      img.src = recipe.image;
      img.alt = recipe.title || 'Recipe photo';
      img.addEventListener('error', () => {
        img.replaceWith(createFallbackImageBox(48));
      });
      hero.appendChild(img);
    } else {
      hero.appendChild(createFallbackImageBox(48));
    }

    const content = el('div', 'modal-content');

    // Title + Save toggle
    const headerRow = el('div', 'modal-header-row');
    const title = el('h2', 'modal-title', recipe.title || 'Untitled Recipe');
    title.id = 'modalTitle';

    const saved = isFavorite(recipe.id);
    const favBtn = el('button', `modal-fav-btn${saved ? ' is-saved' : ''}`);
    favBtn.type = 'button';
    favBtn.dataset.favId = String(recipe.id);
    favBtn.setAttribute('aria-pressed', String(saved));
    favBtn.setAttribute('aria-label', saved ? 'Remove from saved recipes' : 'Save recipe');
    favBtn.append(
      createHeartIcon(16),
      el('span', 'modal-fav-label', saved ? 'Saved' : 'Save recipe')
    );
    favBtn.addEventListener('click', () => toggleFavorite(recipe));

    headerRow.append(title, favBtn);
    content.appendChild(headerRow);

    // Quick tags
    const allTags = [];
    if (Array.isArray(recipe.diets)) recipe.diets.forEach((d) => allTags.push({ label: d, cuisine: false }));
    if (Array.isArray(recipe.cuisines)) recipe.cuisines.forEach((c) => allTags.push({ label: c, cuisine: true }));
    if (allTags.length > 0) {
      const tagList = el('div', 'tag-list');
      tagList.style.marginBottom = '14px';
      allTags.slice(0, 6).forEach(({ label, cuisine }) => {
        tagList.appendChild(el('span', `tag${cuisine ? ' tag-cuisine' : ''}`, label));
      });
      content.appendChild(tagList);
    }

    // Stats bar
    const stats = el('div', 'modal-stats');
    if (recipe.readyInMinutes) {
      const time = el('span', 'meta-item');
      time.append(createClockIcon(16), el('span', '', `${recipe.readyInMinutes} minutes`));
      stats.appendChild(time);
    }
    if (recipe.servings) {
      const servings = el('span', 'meta-item');
      servings.append(createUsersIcon(16), el('span', '', `${recipe.servings} servings`));
      stats.appendChild(servings);
    }
    if (stats.childNodes.length > 0) {
      content.appendChild(stats);
    }

    // Summary (safely converted from HTML to plain text)
    const summaryText = stripHtmlToText(recipe.summary);
    if (summaryText) {
      content.appendChild(el('p', 'modal-summary', summaryText));
    }

    // Ingredients checklist
    if (Array.isArray(recipe.extendedIngredients) && recipe.extendedIngredients.length > 0) {
      const section = el('section', 'modal-section');
      section.appendChild(el('h3', 'modal-section-title', 'Ingredients'));
      const list = el('ul', 'ingredient-list');

      recipe.extendedIngredients.forEach((item, idx) => {
        const text = item.original || item.name;
        if (!text) return;
        const li = el('li', 'ingredient-item');
        const label = document.createElement('label');
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.id = `ing-${recipe.id}-${idx}`;
        label.append(checkbox, el('span', '', text));
        li.appendChild(label);
        list.appendChild(li);
      });

      section.appendChild(list);
      content.appendChild(section);
    }

    // Instructions
    const sections = Array.isArray(recipe.analyzedInstructions)
      ? recipe.analyzedInstructions.filter((s) => Array.isArray(s.steps) && s.steps.length > 0)
      : [];

    const instSection = el('section', 'modal-section');
    instSection.appendChild(el('h3', 'modal-section-title', 'Instructions'));

    if (sections.length > 0) {
      sections.forEach((sec) => {
        if (sec.name) {
          instSection.appendChild(el('h4', 'modal-section-subtitle', sec.name));
        }
        const ol = el('ol', 'steps-list');
        sec.steps.forEach((step, idx) => {
          if (!step.step) return;
          const li = el('li', 'step-item');
          li.append(
            el('span', 'step-num', String(step.number || idx + 1)),
            el('p', 'step-text', step.step)
          );
          ol.appendChild(li);
        });
        instSection.appendChild(ol);
      });
      content.appendChild(instSection);
    } else if (recipe.instructions) {
      const plain = stripHtmlToText(recipe.instructions);
      if (plain) {
        instSection.appendChild(el('p', 'modal-summary', plain));
        content.appendChild(instSection);
      }
    }

    // Source link footer
    if (isSafeHttpUrl(recipe.sourceUrl) || recipe.sourceName) {
      const footer = el('div', 'modal-footer-links');
      footer.appendChild(
        el('span', '', recipe.sourceName ? `Source: ${recipe.sourceName}` : 'Original recipe')
      );
      if (isSafeHttpUrl(recipe.sourceUrl)) {
        const link = el('a', 'source-link', 'View full recipe ↗');
        link.href = recipe.sourceUrl;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        footer.appendChild(link);
      }
      content.appendChild(footer);
    }

    els.modalBody.append(hero, content);
  }

  function closeRecipeModal() {
    if (els.recipeModal.hidden) return;
    state.modalRequestId += 1;
    state.activeModalRecipeId = null;
    els.recipeModal.hidden = true;
    document.body.classList.remove('modal-open');

    if (state.lastFocusedElement && typeof state.lastFocusedElement.focus === 'function') {
      state.lastFocusedElement.focus();
    }
    state.lastFocusedElement = null;
  }

  /* --------------------------------------------------------------------------
     Event Listeners & Initialization
     -------------------------------------------------------------------------- */

  els.brandLink.addEventListener('click', (event) => {
    event.preventDefault();
    setView('discover');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  els.discoverTab.addEventListener('click', () => setView('discover'));
  els.savedTab.addEventListener('click', () => setView('saved'));

  els.modeButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      setMode(btn.dataset.mode);
      els.searchInput.focus();
    });
  });

  els.searchForm.addEventListener('submit', (event) => {
    event.preventDefault();
    runSearch({ append: false });
  });

  els.searchInput.addEventListener('input', updateResetVisibility);

  [els.cuisineSelect, els.dietSelect, els.timeSelect].forEach((select) => {
    select.addEventListener('change', () => {
      updateResetVisibility();
      if (hasAnySearchCriteria(collectSearchParams())) {
        runSearch({ append: false });
      }
    });
  });

  els.resetBtn.addEventListener('click', () => {
    els.searchInput.value = '';
    els.cuisineSelect.value = '';
    els.dietSelect.value = '';
    els.timeSelect.value = '';
    state.lastParams = null;
    state.results = [];
    state.totalResults = 0;
    state.offset = 0;
    updateResetVisibility();
    hideError();
    showEmptyState(
      'Ready when you are',
      'Search by dish, list a few ingredients from your kitchen, or pick a popular idea above to get started.'
    );
    els.searchInput.focus();
  });

  els.chips.forEach((chip) => {
    chip.addEventListener('click', () => {
      setMode('query');
      els.searchInput.value = chip.dataset.chip || chip.textContent.trim();
      updateResetVisibility();
      runSearch({ append: false });
    });
  });

  els.loadMoreBtn.addEventListener('click', () => runSearch({ append: true }));
  els.errorDismiss.addEventListener('click', hideError);

  els.modalClose.addEventListener('click', closeRecipeModal);
  els.recipeModal.addEventListener('click', (event) => {
    if (event.target === els.recipeModal) {
      closeRecipeModal();
    }
  });

  document.addEventListener('keydown', (event) => {
    if (els.recipeModal.hidden) return;

    if (event.key === 'Escape') {
      event.preventDefault();
      closeRecipeModal();
      return;
    }

    if (event.key === 'Tab') {
      const focusable = getFocusableModalElements();
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  });

  // Boot
  updateSavedBadge();
  updateResetVisibility();
})();

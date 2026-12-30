'use strict';

const SPOONACULAR_BASE = 'https://api.spoonacular.com';
const PLACEHOLDER_KEY = 'your_spoonacular_api_key_here';
const REQUEST_TIMEOUT_MS = 10000;
const DEFAULT_NUMBER = 12;
const MAX_NUMBER = 24;
const MAX_QUERY_LENGTH = 160;
const MAX_READY_TIME = 600;

const ALLOWED_CUISINES = new Set([
  'african', 'asian', 'american', 'british', 'cajun', 'caribbean', 'chinese',
  'eastern european', 'european', 'french', 'german', 'greek', 'indian',
  'irish', 'italian', 'japanese', 'jewish', 'korean', 'latin american',
  'mediterranean', 'mexican', 'middle eastern', 'nordic', 'southern',
  'spanish', 'thai', 'vietnamese',
]);

const ALLOWED_DIETS = new Set([
  'gluten free', 'ketogenic', 'vegetarian', 'lacto-vegetarian',
  'ovo-vegetarian', 'vegan', 'pescetarian', 'paleo', 'primal',
  'low fodmap', 'whole30',
]);

function getParam(req, name) {
  let raw;
  if (req.query && Object.prototype.hasOwnProperty.call(req.query, name)) {
    raw = req.query[name];
  } else if (req.url) {
    const parsed = new URL(req.url, 'http://localhost');
    raw = parsed.searchParams.get(name);
  }
  if (Array.isArray(raw)) {
    raw = raw[0];
  }
  if (typeof raw !== 'string') {
    return '';
  }
  return raw.trim();
}

function sendJson(res, statusCode, payload, cacheable = false) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (cacheable) {
    res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
  } else {
    res.setHeader('Cache-Control', 'no-store');
  }
  return res.status(statusCode).json(payload);
}

function normalizeRecipeCard(recipe) {
  return {
    id: recipe.id,
    title: typeof recipe.title === 'string' ? recipe.title : 'Untitled Recipe',
    image: typeof recipe.image === 'string' ? recipe.image : '',
    readyInMinutes: Number.isFinite(recipe.readyInMinutes) ? recipe.readyInMinutes : null,
    servings: Number.isFinite(recipe.servings) ? recipe.servings : null,
    summary: typeof recipe.summary === 'string' ? recipe.summary : '',
    diets: Array.isArray(recipe.diets) ? recipe.diets.slice(0, 6) : [],
    cuisines: Array.isArray(recipe.cuisines) ? recipe.cuisines.slice(0, 4) : [],
    sourceUrl: typeof recipe.sourceUrl === 'string' ? recipe.sourceUrl : '',
    vegetarian: Boolean(recipe.vegetarian),
    vegan: Boolean(recipe.vegan),
    glutenFree: Boolean(recipe.glutenFree),
    dairyFree: Boolean(recipe.dairyFree),
  };
}

function normalizeRecipeDetail(recipe) {
  const ingredients = Array.isArray(recipe.extendedIngredients)
    ? recipe.extendedIngredients.map((item) => ({
        id: item.id,
        name: typeof item.name === 'string' ? item.name : '',
        original: typeof item.original === 'string' ? item.original : '',
        amount: Number.isFinite(item.amount) ? item.amount : null,
        unit: typeof item.unit === 'string' ? item.unit : '',
        aisle: typeof item.aisle === 'string' ? item.aisle : '',
      }))
    : [];

  const instructions = Array.isArray(recipe.analyzedInstructions)
    ? recipe.analyzedInstructions.map((section) => ({
        name: typeof section.name === 'string' ? section.name : '',
        steps: Array.isArray(section.steps)
          ? section.steps.map((step) => ({
              number: Number.isFinite(step.number) ? step.number : 0,
              step: typeof step.step === 'string' ? step.step : '',
            }))
          : [],
      }))
    : [];

  return {
    ...normalizeRecipeCard(recipe),
    dishTypes: Array.isArray(recipe.dishTypes) ? recipe.dishTypes.slice(0, 5) : [],
    sourceName: typeof recipe.sourceName === 'string' ? recipe.sourceName : '',
    extendedIngredients: ingredients,
    analyzedInstructions: instructions,
    instructions: typeof recipe.instructions === 'string' ? recipe.instructions : '',
  };
}

async function fetchSpoonacular(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    return await fetch(url.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }
}

function mapUpstreamError(status) {
  switch (status) {
    case 401:
      return {
        status: 502,
        error: 'Spoonacular rejected the API key. Check SPOONACULAR_API_KEY in your environment settings.',
      };
    case 402:
      return {
        status: 402,
        error: 'Daily Spoonacular API quota reached. Please try again tomorrow or upgrade your plan.',
      };
    case 404:
      return {
        status: 404,
        error: 'Recipe not found.',
      };
    case 429:
      return {
        status: 429,
        error: 'Too many requests right now. Please wait a moment and try again.',
      };
    default:
      return {
        status: 502,
        error: 'Unable to fetch recipes from Spoonacular right now. Please try again shortly.',
      };
  }
}

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return sendJson(res, 405, { error: 'Method not allowed. Use GET.' });
  }

  const apiKey = (process.env.SPOONACULAR_API_KEY || '').trim();
  if (!apiKey || apiKey === PLACEHOLDER_KEY) {
    return sendJson(res, 500, {
      error: 'Server is missing a valid SPOONACULAR_API_KEY environment variable.',
    });
  }

  const idParam = getParam(req, 'id');

  try {
    // Route 1: Full recipe details by ID
    if (idParam !== '') {
      if (!/^\d+$/.test(idParam) || Number(idParam) <= 0) {
        return sendJson(res, 400, { error: 'Recipe id must be a positive integer.' });
      }

      const url = new URL(`/recipes/${encodeURIComponent(idParam)}/information`, SPOONACULAR_BASE);
      url.searchParams.set('includeNutrition', 'false');
      url.searchParams.set('apiKey', apiKey);

      const response = await fetchSpoonacular(url);
      if (!response.ok) {
        const mapped = mapUpstreamError(response.status);
        return sendJson(res, mapped.status, { error: mapped.error });
      }

      const data = await response.json();
      return sendJson(res, 200, normalizeRecipeDetail(data), true);
    }

    // Route 2: Search recipes
    const query = getParam(req, 'query').slice(0, MAX_QUERY_LENGTH);
    const includeIngredients = getParam(req, 'includeIngredients').slice(0, MAX_QUERY_LENGTH);
    const cuisineRaw = getParam(req, 'cuisine').toLowerCase();
    const dietRaw = getParam(req, 'diet').toLowerCase();
    const maxReadyTimeRaw = getParam(req, 'maxReadyTime');
    const numberRaw = getParam(req, 'number');
    const offsetRaw = getParam(req, 'offset');

    const cuisine = ALLOWED_CUISINES.has(cuisineRaw) ? cuisineRaw : '';
    const diet = ALLOWED_DIETS.has(dietRaw) ? dietRaw : '';

    let maxReadyTime = '';
    if (maxReadyTimeRaw !== '') {
      if (!/^\d+$/.test(maxReadyTimeRaw)) {
        return sendJson(res, 400, { error: 'maxReadyTime must be a positive integer.' });
      }
      const parsedTime = Math.min(Math.max(Number(maxReadyTimeRaw), 5), MAX_READY_TIME);
      maxReadyTime = String(parsedTime);
    }

    let number = DEFAULT_NUMBER;
    if (numberRaw !== '') {
      if (!/^\d+$/.test(numberRaw)) {
        return sendJson(res, 400, { error: 'number must be a positive integer.' });
      }
      number = Math.min(Math.max(Number(numberRaw), 1), MAX_NUMBER);
    }

    let offset = 0;
    if (offsetRaw !== '') {
      if (!/^\d+$/.test(offsetRaw)) {
        return sendJson(res, 400, { error: 'offset must be a non-negative integer.' });
      }
      offset = Math.min(Number(offsetRaw), 900);
    }

    if (!query && !includeIngredients && !cuisine && !diet && !maxReadyTime) {
      return sendJson(res, 400, {
        error: 'Provide a search query, ingredients, filter, or recipe id.',
      });
    }

    const url = new URL('/recipes/complexSearch', SPOONACULAR_BASE);
    if (query) url.searchParams.set('query', query);
    if (includeIngredients) url.searchParams.set('includeIngredients', includeIngredients);
    if (cuisine) url.searchParams.set('cuisine', cuisine);
    if (diet) url.searchParams.set('diet', diet);
    if (maxReadyTime) url.searchParams.set('maxReadyTime', maxReadyTime);
    url.searchParams.set('number', String(number));
    url.searchParams.set('offset', String(offset));
    url.searchParams.set('addRecipeInformation', 'true');
    url.searchParams.set('fillIngredients', 'false');
    url.searchParams.set('apiKey', apiKey);

    const response = await fetchSpoonacular(url);
    if (!response.ok) {
      const mapped = mapUpstreamError(response.status);
      return sendJson(res, mapped.status, { error: mapped.error });
    }

    const data = await response.json();
    const results = Array.isArray(data.results) ? data.results.map(normalizeRecipeCard) : [];

    return sendJson(
      res,
      200,
      {
        results,
        offset: Number.isFinite(data.offset) ? data.offset : offset,
        number: Number.isFinite(data.number) ? data.number : number,
        totalResults: Number.isFinite(data.totalResults) ? data.totalResults : results.length,
      },
      true
    );
  } catch (err) {
    if (err && err.name === 'AbortError') {
      return sendJson(res, 504, {
        error: 'Spoonacular took too long to respond. Please try again.',
      });
    }
    return sendJson(res, 502, {
      error: 'A network error occurred while contacting Spoonacular. Please try again.',
    });
  }
};

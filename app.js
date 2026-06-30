require('dotenv').config();
const express = require('express');
const app = express();
const path = require('path');
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const session = require('express-session');
const { MongoStore } = require('connect-mongo');
const flash = require('connect-flash');
const methodOverride = require('method-override');
const passport = require('passport');
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const morgan = require('morgan');
const compression = require('compression');

const userModel       = require('./models/user');
const experienceModel = require('./models/Experience');

// ✅ Route files
const experienceRoutes = require('./routes/experienceRoutes');
const hostRoutes       = require('./routes/hostRoutes');
const adminRoutes      = require('./routes/adminRoutes');
const marketplaceRoutes     = require('./routes/marketplaceRoutes');
const marketplaceAdminRoutes = require('./routes/marketplaceAdminRoutes');
const budgetRoutes          = require('./routes/budgetRoutes');
const wishlistRoutes        = require('./routes/wishlistRoutes');
const pdfRoutes             = require('./routes/pdfRoutes');
const analyticsRoutes       = require('./routes/analyticsRoutes');
const guideRoutes           = require('./routes/guideRoutes');
const { trackPageView, trackEvent } = require('./middleware/analyticsTracker');


// ================== ENV VALIDATION ==================
const IS_PROD = process.env.NODE_ENV === 'production';
const MONGO_URL = process.env.MONGO_URL || 'mongodb://127.0.0.1:27017/TripQuest';

if (IS_PROD) {
    const required = ['SESSION_SECRET', 'MONGO_URL'];
    const missing = required.filter(k => !process.env[k]);
    if (missing.length) {
        console.error('❌  Missing required env vars in production:', missing.join(', '));
        process.exit(1);
    }
    if (process.env.SESSION_SECRET === 'TripQuest_secret_key' ||
        (process.env.SESSION_SECRET || '').length < 32) {
        console.error('❌  SESSION_SECRET is too short/weak for production. Use at least 32 chars.');
        process.exit(1);
    }
}


// ================== DATABASE CONNECTION ==================
mongoose.connect(MONGO_URL)
    .then(() => console.log('✅  MongoDB connected'))
    .catch(err => {
        console.error('❌  MongoDB connection error:', err.message);
        if (IS_PROD) process.exit(1);
    });


// ================== TRUST PROXY (Render / Railway / nginx) ==================
if (IS_PROD || process.env.TRUST_PROXY === '1') {
    app.set('trust proxy', 1);
}


// ================== SECURITY MIDDLEWARE ==================
app.use(helmet({
    // Templates use Tailwind CDN + Google Fonts + inline scripts — keep CSP off for now.
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
}));

// HTTP request logging
app.use(morgan(IS_PROD ? 'combined' : 'dev'));

// Gzip
app.use(compression());


// ================== MIDDLEWARE ==================
app.set('view engine', 'ejs');
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public'), { maxAge: IS_PROD ? '7d' : 0 }));
app.use(methodOverride('_method'));

app.use(session({
    secret: process.env.SESSION_SECRET || 'TripQuest_dev_only_secret_replace_in_prod',
    resave: false,
    saveUninitialized: false,
    store: MongoStore.create({
        mongoUrl: MONGO_URL,
        ttl: 60 * 60 * 24 * 14,  // 14 days
        touchAfter: 60 * 60,     // re-save once per hour at most
        crypto: process.env.SESSION_STORE_SECRET
            ? { secret: process.env.SESSION_STORE_SECRET }
            : undefined,
    }),
    cookie: {
        maxAge:   1000 * 60 * 60 * 24 * 14,  // 14 days
        httpOnly: true,
        sameSite: 'lax',
        secure:   IS_PROD,
    }
}));

app.use(flash());
app.use(passport.initialize());


// ================== RATE LIMITERS ==================
const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,           // 15 min
    max: IS_PROD ? 20 : 100,            // 20 attempts per IP in prod
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many attempts. Please wait a few minutes.' },
});

const apiLimiter = rateLimit({
    windowMs: 60 * 1000,                // 1 min
    max: IS_PROD ? 60 : 300,            // 60 requests/min/IP in prod
    standardHeaders: true,
    legacyHeaders: false,
});

const writeLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: IS_PROD ? 20 : 100,
    standardHeaders: true,
    legacyHeaders: false,
});

// ================== GOOGLE OAUTH ==================
passport.use(new GoogleStrategy({
    clientID:     process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    callbackURL:  process.env.GOOGLE_CALLBACK_URL || '/auth/google/callback'
}, async (accessToken, refreshToken, profile, done) => {
    try {
        const email = profile.emails?.[0]?.value;
        if (!email) return done(new Error('No email from Google'), null);

        // Already has a Google-linked account
        let user = await userModel.findOne({ googleId: profile.id });
        if (user) return done(null, user);

        // Email already registered — link Google to it
        user = await userModel.findOne({ email });
        if (user) {
            user.googleId = profile.id;
            if (!user.profileImage || user.profileImage === '/images/default-host.jpg') {
                user.profileImage = profile.photos?.[0]?.value || user.profileImage;
            }
            await user.save();
            return done(null, user);
        }

        // Brand new user — create account
        user = await userModel.create({
            name:         profile.displayName || 'Traveller',
            email,
            googleId:     profile.id,
            profileImage: profile.photos?.[0]?.value || '/images/default-host.jpg'
        });
        return done(null, user);

    } catch (err) {
        return done(err, null);
    }
}));

// Start Google login
app.get('/auth/google', passport.authenticate('google', { scope: ['profile', 'email'], session: false }));

// Google callback — set session manually to match existing auth system
app.get('/auth/google/callback',
    passport.authenticate('google', { session: false, failureRedirect: '/login?googleError=1' }),
    (req, res) => {
        req.session.userId          = req.user._id;
        req.session.userRole        = req.user.role;
        req.session.shopOwnerStatus = req.user.shopApplicationStatus || null;
        res.redirect('/home');
    }
);

// ✅ Global locals — available in every EJS view automatically
app.use((req, res, next) => {
    res.locals.currentUser      = req.session.userId          || null;
    res.locals.userRole         = req.session.userRole        || null;
    res.locals.shopOwnerStatus  = req.session.shopOwnerStatus || null;
    res.locals.success          = req.flash('success');
    res.locals.error            = req.flash('error');
    next();
});

// ================== ANALYTICS TRACKING MIDDLEWARE ==================
app.use(trackPageView);


// ================== AUTH MIDDLEWARE ==================
function isLoggedIn(req, res, next) {
    if (req.session && req.session.userId) {
        return next();
    }
    res.redirect('/login');
}


// ================== ROUTES ==================

// Root → redirect based on session
app.get('/', function (req, res) {
    if (req.session && req.session.userId) {
        return res.redirect('/home');
    }
    res.redirect('/login');
});

// Home Page (protected)
app.get('/home', isLoggedIn, async function (req, res) {
    try {
        const user = await userModel.findById(req.session.userId);
        const featuredExperiences = await experienceModel
            .find({ status: 'approved' })
            .sort({ createdAt: -1 })
            .limit(3);

        // ── Dynamic reviews for homepage ──
        const reviewModel = require('./models/Review');
        const latestReviews = await reviewModel.find({})
            .sort({ createdAt: -1 })
            .limit(12)
            .lean();

        // Aggregate review stats
        const allReviews = await reviewModel.find({}).lean();
        const totalReviews = allReviews.length;
        let avgRating = '0.0';
        if (totalReviews > 0) {
            const sum = allReviews.reduce((s, r) => s + r.rating, 0);
            avgRating = (sum / totalReviews).toFixed(1);
        }

        // User + experience counts
        const totalUsers = await userModel.countDocuments();
        const totalExperiences = await experienceModel.countDocuments({ status: 'approved' });

        const reviewStats = {
            totalReviews,
            avgRating,
            totalUsers,
            totalExperiences,
        };

        // ── Featured destinations from dataset ──
        const featuredDestinations = exploreData.getFeaturedDestinations();

        // ── Total destinations count from dataset ──
        const totalDestinations = exploreData.STATE_REGISTRY.length;

        res.render("home", {
            user,
            featuredExperiences,
            latestReviews,
            reviewStats,
            featuredDestinations,
            totalDestinations,
            chatbotUrl:  process.env.CHATBOT_URL || 'http://localhost:5000',
            currentUser: req.session.userId,
            userRole:    req.session.userRole
        });
    } catch (err) {
        console.error(err);
        res.redirect('/login');
    }
});

// Login Page — GET
app.get('/login', function (req, res) {
    if (req.session && req.session.userId) {
        return res.redirect('/home');
    }
    res.render("login", { error: null, activeTab: 'login' });
});

// Register Page — GET
app.get('/register', function (req, res) {
    if (req.session && req.session.userId) {
        return res.redirect('/home');
    }
    res.render("login", { error: null, activeTab: 'signup' });
});


// ================== REGISTER — POST ==================
app.post('/register', authLimiter, async function (req, res) {
    try {
        const { name, email, password, confirmPassword } = req.body;

        if (!name || !email || !password || !confirmPassword) {
            return res.render("login", {
                error: "All fields are required.",
                activeTab: 'signup'
            });
        }

        if (password !== confirmPassword) {
            return res.render("login", {
                error: "Passwords do not match.",
                activeTab: 'signup'
            });
        }

        if (password.length < 8) {
            return res.render("login", {
                error: "Password must be at least 8 characters.",
                activeTab: 'signup'
            });
        }

        const existingUser = await userModel.findOne({ email });
        if (existingUser) {
            return res.render("login", {
                error: "An account with this email already exists.",
                activeTab: 'signup'
            });
        }

        const hashedPassword = await bcrypt.hash(password, 10);

        const newUser = await userModel.create({
            name,
            email,
            password: hashedPassword
        });

        req.session.userId          = newUser._id;
        req.session.userRole        = newUser.role;
        req.session.shopOwnerStatus = newUser.shopApplicationStatus || null;
        res.redirect('/home');

    } catch (err) {
        console.error(err);
        res.render("login", {
            error: "Something went wrong. Please try again.",
            activeTab: 'signup'
        });
    }
});


// ================== LOGIN — POST ==================
app.post('/login', authLimiter, async function (req, res) {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.render("login", {
                error: "Email and password are required.",
                activeTab: 'login'
            });
        }

        const user = await userModel.findOne({ email });
        if (!user) {
            return res.render("login", {
                error: "No account found with that email.",
                activeTab: 'login'
            });
        }

        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) {
            return res.render("login", {
                error: "Incorrect password. Please try again.",
                activeTab: 'login'
            });
        }

        req.session.userId          = user._id;
        req.session.userRole        = user.role;
        req.session.shopOwnerStatus = user.shopApplicationStatus || null;
        res.redirect('/home');

    } catch (err) {
        console.error(err);
        res.render("login", {
            error: "Something went wrong. Please try again.",
            activeTab: 'login'
        });
    }
});


// ================== PROFILE (DYNAMIC) ==================
const profileController = require('./controllers/profileController');
app.get('/profile', isLoggedIn, profileController.renderProfile);

// ── Profile API endpoints ──
app.post('/api/save-place',   writeLimiter, profileController.savePlace);
app.get('/api/saved-places',  apiLimiter,   profileController.getSavedPlaces);
app.get('/api/profile-stats', apiLimiter,   profileController.getProfileStats);


// ================== ABOUT PAGE ==================
app.get('/about', async function (req, res) {
    try {
        const Review     = require('./models/Review');
        const user       = req.session.userId ? await userModel.findById(req.session.userId) : null;
        const totalUsers       = await userModel.countDocuments();
        const totalReviews     = await Review.countDocuments();
        const totalExperiences = await experienceModel.countDocuments();

        res.render('about', {
            user,
            currentUser: req.session.userId,
            userRole:    req.session.userRole,
            stats: { totalUsers, totalReviews, totalExperiences }
        });
    } catch (err) {
        console.error('About page error:', err);
        res.render('about', { user: null, currentUser: null, userRole: null, stats: { totalUsers: 0, totalReviews: 0, totalExperiences: 0 } });
    }
});

// ================== EXPLORE DATA UTILITY ==================
const exploreData = require('./utils/exploreData');

// ================== EXPLORE PAGE — All States ==================
app.get('/explore', isLoggedIn, async function (req, res) {
    try {
        const user = await userModel.findById(req.session.userId);
        res.render("explore", {
            user,
            currentUser: req.session.userId,
            userRole:    req.session.userRole,
            states:           exploreData.STATES,
            unionTerritories: exploreData.UNION_TERRITORIES,
            categories:       exploreData.CATEGORIES,
            trending:         exploreData.TRENDING_SEARCHES,
        });
    } catch (err) {
        console.error(err);
        res.redirect('/home');
    }
});

// ================== EXPLORE STATE — State Detail ==================
app.get('/explore/category/:type', isLoggedIn, async function (req, res) {
    try {
        const user = await userModel.findById(req.session.userId);
        const { category, results } = exploreData.getCategoryResults(req.params.type);

        if (!category) return res.redirect('/explore');

        res.render("category", {
            user,
            currentUser: req.session.userId,
            userRole:    req.session.userRole,
            category,
            results,
        });
    } catch (err) {
        console.error(err);
        res.redirect('/explore');
    }
});

app.get('/explore/:stateId', isLoggedIn, async function (req, res) {
    try {
        const user = await userModel.findById(req.session.userId);
        const stateMeta = exploreData.getStateMeta(req.params.stateId);

        if (!stateMeta) return res.redirect('/explore');

        const data = exploreData.getStateData(req.params.stateId);
        if (!data || !data.cities) return res.redirect('/explore');

        const { popular, hiddenGems } = exploreData.classifyCities(data.cities);

        // Mark each city with its classification
        const allCities = data.cities.map(city => {
            const isHidden = hiddenGems.some(h => h.id === city.id);
            return { ...city, _isHiddenGem: isHidden };
        });

        // Hero image: use first city's image or state fallback
        const heroImage = (data.cities[0] && data.cities[0].hero_image) || stateMeta.image;

        const totalPlaces = data.cities.reduce((sum, c) => sum + (c.places ? c.places.length : 0), 0);

        res.render("state", {
            user,
            currentUser: req.session.userId,
            userRole:    req.session.userRole,
            stateMeta,
            cities:           allCities,
            totalCities:      data.cities.length,
            totalPlaces,
            popularCount:     popular.length,
            hiddenGemsCount:  hiddenGems.length,
            heroImage,
        });
    } catch (err) {
        console.error(err);
        res.redirect('/explore');
    }
});

// ================== SEARCH PAGE ==================
app.get('/search', isLoggedIn, async function (req, res) {
    try {
        const user = await userModel.findById(req.session.userId);
        const query = (req.query.q || '').trim();
        const results = query ? exploreData.searchAllStates(query) : [];

        res.render("search", {
            user,
            currentUser: req.session.userId,
            userRole:    req.session.userRole,
            query,
            results,
            trending: exploreData.TRENDING_SEARCHES,
        });
    } catch (err) {
        console.error(err);
        res.redirect('/explore');
    }
});

// ================== LIVE SEARCH API ==================
app.get('/api/search', apiLimiter, function (req, res) {
    const query = (req.query.q || '').trim();
    if (!query || query.length < 2) return res.json({ results: [] });
    const results = exploreData.searchAllStates(query);
    res.json({ results: results.slice(0, 15) });
});



// ================== CITY DETAIL PAGE ==================
// ✅ NEW — Renders city.ejs (individual city page).
// Query params ?state=punjab&id=amritsar are read client-side in city.ejs,
// Express just needs to serve the view.
app.get('/city', isLoggedIn, async function (req, res) {
    try {
        const user = await userModel.findById(req.session.userId);
        res.render("city", {
            user,
            currentUser: req.session.userId,
            userRole:    req.session.userRole,
            GOOGLE_MAPS_API_KEY: process.env.GOOGLE_MAPS_API_KEY || ''
        });
    } catch (err) {
        console.error(err);
        res.redirect('/explore');
    }
});


// ================== LOGOUT ==================
app.get('/logout', function (req, res) {
    req.session.destroy(function (err) {
        if (err) console.error(err);
        res.redirect('/login');
    });
});


// ================== CRUD ROUTES (protected) ==================
app.get('/read', isLoggedIn, async function (req, res) {
    let allusers = await userModel.find();
    res.render("read", { users: allusers });
});

app.get('/delete/:id', isLoggedIn, async function (req, res) {
    await userModel.findOneAndDelete({ _id: req.params.id });
    res.redirect("/read");
});

app.get('/edit/:id', isLoggedIn, async function (req, res) {
    let user = await userModel.findOne({ _id: req.params.id });
    res.render("edit", { user });
});

app.post('/update/:id', isLoggedIn, async function (req, res) {
    let { image, name, email } = req.body;
    await userModel.findOneAndUpdate(
        { _id: req.params.id },
        { email, image, name },
        { new: true }
    );
    res.redirect('/read');
});

app.post('/create', isLoggedIn, async function (req, res) {
    let { name, email, image } = req.body;
    await userModel.create({ name, email, image });
    res.redirect("/read");
});


// ================== PLACE PAGES ==================
app.get('/varanasi', isLoggedIn, async function (req, res) {
    try {
        const user = await userModel.findById(req.session.userId);
        res.render("varanasi", {
            user,
            currentUser: req.session.userId,
            userRole:    req.session.userRole
        });
    } catch (err) {
        res.redirect('/home');
    }
});

app.get('/jaisalmer', isLoggedIn, async function (req, res) {
    try {
        const user = await userModel.findById(req.session.userId);
        res.render("jaisalmer", {
            user,
            currentUser: req.session.userId,
            userRole:    req.session.userRole
        });
    } catch (err) {
        res.redirect('/home');
    }
});

app.get('/kedarkantha', isLoggedIn, async function (req, res) {
    try {
        const user = await userModel.findById(req.session.userId);
        res.render("kedarkanth", {
            user,
            currentUser: req.session.userId,
            userRole:    req.session.userRole
        });
    } catch (err) {
        res.redirect('/home');
    }
});


// ================== EXPERIENCE / HOST / ADMIN ROUTES ==================
app.use('/experiences',       experienceRoutes);
app.use('/host',              hostRoutes);
app.use('/admin/experiences', adminRoutes);

// ================== MARKETPLACE ROUTES ==================
app.use('/marketplace',       marketplaceRoutes);
app.use('/admin/marketplace', marketplaceAdminRoutes);

// ================== NEW MODULE ROUTES ==================
app.use('/budget',            budgetRoutes);
app.use('/wishlist',          wishlistRoutes);
app.use('/api/pdf',           pdfRoutes);
app.use('/admin/analytics',   analyticsRoutes);
app.use('/guides',            guideRoutes);

// ── Admin: Manage Guides ──
const guideController = require('./controllers/guideController');
const { isAdmin: isAdminMw } = require('./middleware/auth');
app.get('/admin/guides',          (req, res, next) => { if (req.session && req.session.userId) return next(); res.redirect('/login'); }, isAdminMw, guideController.adminManageGuides);
app.put('/admin/guides/:id/status', (req, res, next) => { if (req.session && req.session.userId) return next(); res.redirect('/login'); }, isAdminMw, guideController.adminUpdateGuideStatus);


// ================== HEALTH CHECK ==================
// Used by host monitoring (Render, Railway, UptimeRobot) — no auth, no data leak.
app.get('/healthz', (req, res) => {
    const mongoOk = mongoose.connection.readyState === 1;
    res.status(mongoOk ? 200 : 503).json({
        status: mongoOk ? 'ok' : 'degraded',
        mongo:  mongoOk ? 'connected' : mongoose.connection.readyState,
        uptime: Math.round(process.uptime())
    });
});

// NOTE: Admin promotion is done via CLI for safety, not a web route.
//   npm run make-admin -- user@example.com
//   npm run list-admins
// ── node-fetch for proxying to external APIs ──
const fetch = (...args) => import('node-fetch').then(({default: f}) => f(...args));

// ── Weather API proxy → live temperature for any city ──
app.get('/api/weather', apiLimiter, async function(req, res) {
    const city = (req.query.city || '').trim();
    if (!city) return res.status(400).json({ error: 'city query param required' });

    const WEATHER_API_KEY = process.env.WEATHER_API_KEY;
    if (!WEATHER_API_KEY) {
        return res.status(503).json({ error: 'Weather service not configured' });
    }
    const url = `https://api.weatherapi.com/v1/current.json?key=${WEATHER_API_KEY}&q=${encodeURIComponent(city + ', India')}&aqi=no`;

    try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 6000);

        const resp = await fetch(url, {
            headers: { 'User-Agent': 'ExploreIndia/1.0' },
            signal: controller.signal
        });
        clearTimeout(timeout);

        if (!resp.ok) {
            return res.status(resp.status).json({ error: 'Weather API error' });
        }

        const data = await resp.json();
        const c = data.current;
        return res.json({
            city:       data.location.name,
            region:     data.location.region,
            temp_c:     c.temp_c,
            feels_like: c.feelslike_c,
            condition:  c.condition.text,
            icon:       'https:' + c.condition.icon,
            humidity:   c.humidity,
            wind_kph:   c.wind_kph,
            is_day:     c.is_day
        });
    } catch (err) {
        console.error('[Weather API Error]', err.message);
        return res.status(500).json({ error: 'Weather data unavailable' });
    }
});


// ── AI Chat proxy → forwards to Flask on :5000 ──

app.post('/api/chat', isLoggedIn, apiLimiter, async function(req, res) {
    try {
        const { message, history } = req.body;
        if (!message || !message.trim()) {
            return res.status(400).json({ error: 'message required' });
        }

        const CHATBOT_URL = process.env.CHATBOT_URL || 'http://127.0.0.1:5000';
        const controller = new AbortController();
        const t = setTimeout(() => controller.abort(), 15000);

        const flaskRes = await fetch(CHATBOT_URL + '/api/chat', {
            method: 'POST',
            headers: { 
                'Content-Type': 'application/json',
                'X-Forwarded-For': req.ip
            },
            body: JSON.stringify({ message, history: history || [] }),
            signal: controller.signal
        });
        clearTimeout(t);

        if (!flaskRes.ok) {
            const errText = await flaskRes.text();
            return res.status(flaskRes.status).json({ error: errText });
        }

        const data = await flaskRes.json();
        trackEvent('chatbot_message', req.session.userId, { metadata: { messageLength: message.length } });
        return res.json(data);

    } catch (err) {
        console.error('[Chat Proxy Error]', err.message);
        return res.status(503).json({ error: 'AI assistant temporarily unavailable.' });
    }
});

// ── Config Keys Proxy ──
app.get('/api/config/keys', isLoggedIn, async function(req, res) {
    try {
        const CHATBOT_URL = process.env.CHATBOT_URL || 'http://127.0.0.1:5000';
        const flaskRes = await fetch(CHATBOT_URL + '/api/config/keys');
        const data = await flaskRes.json();
        return res.json(data);
    } catch (err) {
        console.error('[Config Keys Proxy Error]', err.message);
        return res.status(503).json({ error: 'Config keys service temporarily unavailable.' });
    }
});

// ── Saved Trips Proxies ──
app.get('/api/trips', isLoggedIn, async function(req, res) {
    try {
        const CHATBOT_URL = process.env.CHATBOT_URL || 'http://127.0.0.1:5000';
        const flaskRes = await fetch(CHATBOT_URL + '/api/trips', {
            headers: {
                'X-Forwarded-For': req.ip
            }
        });
        const data = await flaskRes.json();
        return res.json(data);
    } catch (err) {
        console.error('[Get Trips Proxy Error]', err.message);
        return res.status(503).json({ error: 'Trips service temporarily unavailable.' });
    }
});

app.post('/api/trips', isLoggedIn, async function(req, res) {
    try {
        const CHATBOT_URL = process.env.CHATBOT_URL || 'http://127.0.0.1:5000';
        const flaskRes = await fetch(CHATBOT_URL + '/api/trips', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-Forwarded-For': req.ip
            },
            body: JSON.stringify(req.body)
        });
        const data = await flaskRes.json();
        return res.json(data);
    } catch (err) {
        console.error('[Post Trip Proxy Error]', err.message);
        return res.status(503).json({ error: 'Trips service temporarily unavailable.' });
    }
});

app.delete('/api/trips/:tid', isLoggedIn, async function(req, res) {
    try {
        const CHATBOT_URL = process.env.CHATBOT_URL || 'http://127.0.0.1:5000';
        const flaskRes = await fetch(CHATBOT_URL + `/api/trips/${req.params.tid}`, {
            method: 'DELETE',
            headers: {
                'X-Forwarded-For': req.ip
            }
        });
        const data = await flaskRes.json();
        return res.json(data);
    } catch (err) {
        console.error('[Delete Trip Proxy Error]', err.message);
        return res.status(503).json({ error: 'Trips service temporarily unavailable.' });
    }
});

// ── Share Trip Proxy ──
app.post('/api/share', isLoggedIn, async function(req, res) {
    try {
        const CHATBOT_URL = process.env.CHATBOT_URL || 'http://127.0.0.1:5000';
        const flaskRes = await fetch(CHATBOT_URL + '/api/share', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-Forwarded-For': req.ip
            },
            body: JSON.stringify(req.body)
        });
        const data = await flaskRes.json();
        return res.json(data);
    } catch (err) {
        console.error('[Share Trip Proxy Error]', err.message);
        return res.status(503).json({ error: 'Share service temporarily unavailable.' });
    }
});
const reviewRoutes = require("./routes/reviewRoutes");
app.use("/reviews", reviewRoutes);

// ── Experiences API for Chatbot — exposes approved experiences to the Python chatbot ──
app.get('/api/experiences-for-chatbot', async function(req, res) {
    try {
        const city = (req.query.city || '').trim();
        let query = { status: 'approved' };
        if (city) query.city = new RegExp(city, 'i');

        const experiences = await experienceModel.find(query)
            .sort({ date: 1, createdAt: -1 })
            .limit(50)
            .lean();

        const formatted = experiences.map(e => ({
            title:        e.title,
            category:     e.category,
            city:         e.city,
            state:        e.state,
            placeName:    e.placeName,
            date:         e.date,
            time:         e.time,
            duration:     e.duration,
            isFree:       e.isFree,
            price:        e.price,
            hostName:     e.hostName,
            description:  e.description ? e.description.slice(0, 150) : '',
            highlights:   e.highlights || [],
            languages:    e.languages  || [],
            rating:       e.rating,
            reviewsCount: e.reviewsCount,
        }));

        res.json({ experiences: formatted, total: formatted.length, source: 'mongodb' });
    } catch (err) {
        console.error('[Experiences-for-Chatbot Error]', err.message);
        res.status(500).json({ error: 'Could not fetch experiences', experiences: [] });
    }
});

// ── Reviews API for Chatbot — exposes MongoDB reviews to the Python chatbot ──
app.get('/api/reviews-for-chatbot', async function(req, res) {
    try {
        const Review = require('./models/Review');
        const reviews = await Review.find({})
            .sort({ createdAt: -1 })
            .limit(500)
            .lean();

        const formatted = reviews.map(r => ({
            city:       r.city,
            state:      r.state,
            rating:     r.rating,
            reviewText: r.reviewText,
            username:   r.username,
            createdAt:  r.createdAt
        }));

        res.json({
            reviews: formatted,
            total:   formatted.length,
            source:  'mongodb'
        });
    } catch (err) {
        console.error('[Reviews-for-Chatbot Error]', err.message);
        res.status(500).json({ error: 'Could not fetch reviews', reviews: [] });
    }
});


// ================== 404 HANDLER ==================
app.use(function (req, res) {
    if (req.accepts('html')) {
        return res.status(404).send(
            '<div style="font-family:system-ui,sans-serif;text-align:center;padding:60px 20px">' +
            '<h1 style="font-size:3rem;margin:0">404</h1>' +
            '<p style="color:#666;margin:10px 0 24px">That page does not exist.</p>' +
            '<a href="/home" style="background:#00AA6C;color:#fff;padding:10px 22px;border-radius:8px;text-decoration:none;font-weight:700">← Back to home</a>' +
            '</div>'
        );
    }
    res.status(404).json({ error: 'Not found' });
});

// ================== GLOBAL ERROR HANDLER ==================
app.use(function (err, req, res, next) {
    console.error('[Unhandled error]', err);
    const status = err.status || 500;
    const isHtml = req.accepts('html');
    if (IS_PROD) {
        if (isHtml) {
            return res.status(status).send(
                '<div style="font-family:system-ui,sans-serif;text-align:center;padding:60px 20px">' +
                '<h1 style="font-size:3rem;margin:0">Something went wrong</h1>' +
                '<p style="color:#666;margin:10px 0 24px">Please try again in a moment.</p>' +
                '<a href="/home" style="background:#00AA6C;color:#fff;padding:10px 22px;border-radius:8px;text-decoration:none;font-weight:700">← Back to home</a>' +
                '</div>'
            );
        }
        return res.status(status).json({ error: 'Internal server error' });
    }
    // Dev: leak details for debugging
    if (isHtml) {
        return res.status(status).type('text/plain')
            .send((err.stack || err.message || String(err)));
    }
    res.status(status).json({ error: err.message, stack: err.stack });
});

// ================== GRACEFUL SHUTDOWN ==================
process.on('SIGTERM', shutdown);
process.on('SIGINT',  shutdown);
function shutdown() {
    console.log('\nShutting down...');
    mongoose.connection.close(false).then(() => process.exit(0));
}

// ================== SERVER ==================
const PORT = parseInt(process.env.PORT, 10) || 3000;
app.listen(PORT, () => {
    console.log(`✅  Server running on http://localhost:${PORT}  (${IS_PROD ? 'production' : 'development'})`);
});

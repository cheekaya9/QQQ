# PROJECT_CONTEXT.md - Arabic Courier Management SPA

## Goal
A single-page application (SPA) for managing courier shipments in Arabic, featuring real-time tracking, representative management, financial calculations, and archive analysis. Built for logistics companies to manage daily shipment operations, track deliveries, handle returns, and generate reports.

## Architecture
- **Frontend**: Vanilla JavaScript SPA with Tailwind CSS (CDN), RTL Arabic layout
- **Backend**: Supabase (PostgreSQL + Auth + RPC functions)
- **Auth**: Supabase Auth with custom bcryptjs password verification
- **Routing**: Hash-based client-side routing (`#/login`, `#/`, `#/dev`)
- **State**: Global `D` object for dashboard state, `Auth` object for authentication
- **No build system**: Scripts loaded sequentially via `<script>` tags

## Folder Structure
```
├── index.html              # SPA shell, CDN links, script loading order
├── css/
│   └── app.css            # CSS variables, keyframes, theme, scrollbar styles
├── js/
│   ├── 01-config.js       # Supabase URL/key (base64), table encodings, dev credentials
│   ├── 02-utils.js        # Utility functions (enNum, formatDate, escHtml)
│   ├── 03-toast.js        # Toast notification system (success/error/info)
│   ├── 04-supabase-service.js # Supabase client, CRUD helpers, RPC callers, encryption
│   ├── 05-auth.js         # Auth object (login/logout/register/demo), bcrypt verification
│   ├── 06-theme.js        # Theme toggler (dark/light), localStorage persistence
│   ├── 07-router.js       # Hash-based router with role-based redirects
│   ├── 08-icons.js        # SVG icon library (60+ icons) + icon() helper
│   ├── 09-page-login.js   # Login/register/OTP UI, phone validation, "remember me"
│   ├── 10a-dashboard-core.js # Dashboard state, shared render functions, event binding
│   ├── 10b-dashboard-admin.js # Admin tab views (stats, users, archive)
│   ├── 10c-dashboard-rep.js   # Rep/follower views (shipments, filters, status updates)
│   ├── 11-page-dev-settings.js # Dev settings stub page
│   └── 12-init.js         # App entry point (Auth.init() + handleRoute())
└── supabase/
    ├── all_rpc_functions.sql  # All 4 RPC function definitions
    ├── get_archive_stats.sql  # Archive stats RPC
    └── get_daily_summary.sql  # Daily summary RPC
```

## Data Flow
1. **Initialization**: `12-init.js` calls `Auth.init()` → checks localStorage for session → `handleRoute()` routes to login or dashboard
2. **Login**: `09-page-login.js` validates credentials → `Auth.login()` → Supabase Auth → stores user in localStorage → redirects to `#/`
3. **Dashboard Load**: `10a-dashboard-core.js` initializes `D` state → loads user profile → fetches invoices via RPC → renders based on role
4. **Real-time Updates**: Polling every 30 seconds for new shipments, manual refresh via pull-to-refresh
5. **Status Updates**: `10c-dashboard-rep.js` calls `update_shipment_status()` RPC → updates local state → re-renders affected cards

## Database Schema
### Tables
- **`invoices`** (Shipments): 
  - `id` (uuid, PK)
  - `اليومية` (text) - Daily batch identifier
  - `الحالة` (text) - Status (جديد/تم/elledit/شحن/الغاء/ملغي/مرتجع)
  - `المدفوع` (numeric) - Paid amount
  - `عمولة المندوب` (numeric) - Representative commission
  - `المندوب` (text) - Assigned representative
  - `عميل` (text) - Customer name (encrypted)
  - `تليفون` (text) - Phone number (encrypted)
  - `العنوان` (text) - Address (encrypted)
  - `ملاحظات` (text) - Notes
  - `سبب الحالة` (text) - Status reason
  - `تاريخ الاتصال` (text) - Contact date
  - `تاريخ التحديث` (text) - Update date
  - `مؤرشف` (boolean) - Archive flag
  - `تتبع` (boolean) - Follow-up flag
  - `تفضيلات` (text) - Favorites (JSON)
  - `created_at` (timestamp)
  - `user_id` (uuid, FK to auth.users)

- **`users`** (User Profiles):
  - `id` (uuid, PK, FK to auth.users)
  - `الاسم` (text) - Display name
  - `الدور` (text) - Role (admin/rep/follower/demo-rep/dev-account)
  - `رقم_الهاتف` (text) - Phone number
  - `عمولة_المندوب` (numeric) - Default commission rate
  - `created_at` (timestamp)

### RPC Functions
1. **`get_daily_summary()`**: Returns daily batch counts and archive status
2. **`get_archive_summary()`**: Status counts + financial totals for archived shipments
3. **`get_archive_daily_summary()`**: Per-day breakdown of archived shipments
4. **`get_archive_rep_summary()`**: Representative performance in archived shipments

### Indexes
- `idx_invoices_daily` on `invoices("اليومية")` for fast GROUP BY queries

## Auth & Authorization
### Authentication Flow
1. **Login**: Phone number + password → bcryptjs comparison → Supabase Auth session
2. **Registration**: New user → bcryptjs hash → Supabase Auth + users table insert
3. **Session**: localStorage `courier_user` stores user profile (not auth token)
4. **Logout**: Clears localStorage, redirects to `#/login`

### Role-Based Access Control
| Role | Permissions |
|------|-------------|
| **admin** | Full access: stats, user management, archive analysis, all shipment operations |
| **rep** | View assigned shipments, update status, add notes, mark follow-ups |
| **follower** | View-only access to shipments, no status updates |
| **demo-rep** | Read-only demo account for testing |
| **dev-account** | Admin access + dev settings page (`#/dev`) |

### Security Measures
- Names encrypted with base64 + SALT before storage
- Supabase Row Level Security (RLS) enabled
- RPC functions use `SECURITY DEFINER` for controlled access
- Passwords hashed with bcryptjs (cost factor 10)

## Pages & Components
### Pages
1. **Login Page** (`09-page-login.js`):
   - Phone number input with Arabic/English digit conversion
   - Password input with show/hide toggle
   - "Remember me" checkbox (persists session)
   - Register/Login mode toggle
   - OTP verification for new registrations

2. **Dashboard** (`10a-dashboard-core.js`):
   - Role-based layout (admin vs rep/follower)
   - Tab navigation (stats/users/archive for admins)
   - Pull-to-refresh gesture
   - Infinite scroll for shipment lists

3. **Dev Settings** (`11-page-dev-settings.js`):
   - Stub page for development tools
   - Only accessible to `dev-account` role

### Key Components
- **Shipment Card**: Displays shipment details with status badges, action buttons
- **Status Update Dialog**: Multi-step status change with reason selection
- **Price Edit Dialog**: Dual-mode (edit price/shipping) with validation
- **Archive Analysis**: Status rings, daily bars, rep leaderboard
- **User Management**: Create/edit users, role assignment
- **Toast Notifications**: Success/error/info messages with auto-dismiss

## Business Logic
### Shipment Lifecycle
```
جديد (New) → يتم التوصيل (Out for Delivery) → تم (Delivered) → مؤرشف (Archived)
                ↓
            الغاء (Cancelled) → ملغي (Cancelled Final) → مؤرشف (Archived)
                ↓
            مرتجع (Returned) → مؤرشف (Archived)
```

### Status Transitions
- **جديد → يتم التوصيل**: Rep picks up shipment
- **يتم التوصيل → تم**: Successful delivery
- **يتم التوصيل → الغاء**: Delivery failed (requires reason)
- **الغاء → ملغي**: Final cancellation confirmation
- **تم/الغاء → مرتجع**: Return processing
- **Any → تعديل سعر**: Price adjustment (admin only)

### Financial Calculations
- **Commission**: `عمولة المندوب` field (per-shipment or default from user profile)
- **Remittance**: `المدفوع - عمولة المندوب` (amount to transfer to rep)
- **Archive Totals**: Sums of paid amounts and commissions for delivered/price-edited/shipped statuses

### Archive System
- Shipments archived when status reaches terminal state (تم/ملغي/مرتجع)
- Archive flag (`مؤرشف`) set to true
- Archive analysis shows:
  - Status distribution (pie chart rings)
  - Daily volume trends (bar charts)
  - Representative performance (leaderboard with progress bars)

## APIs & External Services
### Supabase APIs
- **Auth API**: `supabase.auth.signUp()`, `signInWithPassword()`, `signOut()`
- **Database API**: `supabase.from('invoices').select()`, `.insert()`, `.update()`
- **RPC API**: `supabase.rpc('get_daily_summary')`, etc.

### External CDNs
- **Tailwind CSS**: `https://cdn.tailwindcss.com`
- **Supabase JS**: `https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2`
- **bcryptjs**: `https://cdn.jsdelivr.net/npm/bcryptjs@3/dist/bcrypt.min.js`
- **Google Fonts**: Cairo font family (400-800 weights)

## Environment Variables
### Supabase Configuration (in `01-config.js`)
```javascript
const CONFIG = {
  SUPABASE_URL: 'https://iodyohssotttmbrapgbk.supabase.co', // Base64 encoded
  SUPABASE_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...', // Base64 encoded
  TABLES: {
    INVOICES: 'invoices',
    USERS: 'users'
  },
  SALT: 'courier-app-salt-2024' // For name encryption
};
```

### LocalStorage Keys
- `courier_user`: User profile data (id, name, role, phone)
- `theme`: 'dark' or 'light'
- `adminActiveTab`: Last active admin tab (stats/users/archive)

## UI/UX Design
### Design System
- **Colors**: Dark theme (default) with light mode toggle
- **Typography**: Cairo font family, Arabic numerals via `enNum()` helper
- **Spacing**: Tailwind CSS utility classes (p-4, m-2, gap-3, etc.)
- **Border Radius**: Rounded corners (rounded-xl, rounded-2xl)
- **Shadows**: Subtle shadows for depth (shadow-lg, shadow-xl)

### RTL Support
- `<html dir="rtl">` for right-to-left layout
- Flexbox/grid with `flex-row-reverse` for RTL alignment
- Arabic text alignment with `text-right`

### Responsive Design
- Mobile-first approach with Tailwind breakpoints
- Flexible grid layouts (grid-cols-1, md:grid-cols-2, lg:grid-cols-3)
- Touch-friendly buttons and inputs (min 44px height)

### Animations
- **fadeIn**: `@keyframes fadeIn` for page transitions
- **barGrow**: `@keyframes barGrow` for chart animations
- **Toast**: Slide-in from top with auto-dismiss

## Current Features
### Admin Dashboard
- **Stats Tab**: Daily shipment counts, status distribution, financial summaries
- **Users Tab**: Create/edit users, role management, commission rates
- **Archive Tab**: 
  - Status rings (pie charts) showing distribution
  - Daily volume bar charts with pixel-based heights
  - Representative leaderboard with progress bars

### Rep Dashboard
- **Shipment List**: Filterable by status, date, search
- **Status Updates**: Multi-step dialogs with reason selection
- **Price Editing**: Dual-mode (price/shipping) with validation
- **Follow-ups**: Mark shipments for follow-up, add notes
- **Favorites**: Save frequently accessed shipments

### Common Features
- **Search**: Real-time search across shipment fields
- **Filters**: Status, date range, representative
- **Pull-to-refresh**: Gesture-based data refresh
- **Infinite scroll**: Load more shipments on scroll
- **Toast notifications**: Success/error feedback
- **Theme toggle**: Dark/light mode with persistence

## Missing Features & Future Improvements
### Short-term (Next Sprint)
- [ ] Offline support with Service Worker
- [ ] Push notifications for status changes
- [ ] Batch operations (bulk status updates)
- [ ] Export to Excel/PDF
- [ ] Advanced filtering (date ranges, multiple statuses)

### Medium-term (Next Quarter)
- [ ] Real-time updates via Supabase WebSocket
- [ ] Maps integration for delivery tracking
- [ ] Customer SMS notifications
- [ ] Multi-language support (English)
- [ ] Mobile app (React Native/Flutter)

### Long-term (Next Year)
- [ ] AI-powered route optimization
- [ ] Predictive analytics for delivery times
- [ ] Integration with payment gateways
- [ ] Warehouse management module
- [ ] Customer portal for tracking

## Known Issues & Technical Debt
### Current Bugs
1. **CSS Percentage Heights**: Bar charts use pixel-based heights as workaround for CSS percentage bug
2. **Tab Persistence**: `adminActiveTab` localStorage fix implemented but needs testing
3. **Status Ring Text**: `text-text-main` class added for better contrast

### Technical Debt
- **No TypeScript**: JavaScript only, no type safety
- **No Tests**: No unit/integration tests
- **No Linting**: No ESLint/Prettier configuration
- **No CI/CD**: Manual deployment process
- **CDN Dependencies**: External CDNs may be blocked in some regions

### Performance Issues
- **Large Dataset Rendering**: 1000+ shipments cause slow rendering
- **Polling Overhead**: 30-second polling may be excessive
- **Encryption Overhead**: Base64 + SALT encryption on every render

## Performance Optimizations
### Implemented
- **Lazy Loading**: Load shipments in batches (50 at a time)
- **Debounced Search**: 300ms delay for search input
- **Cached RPC Results**: Store daily summary in `D.dailyData`
- **Virtual Scrolling**: Not implemented (potential improvement)

### Recommended
- **WebSocket Updates**: Replace polling with real-time subscriptions
- **Image Optimization**: Use WebP for any future images
- **Code Splitting**: Not applicable (single bundle)
- **CDN Caching**: Add cache headers for static assets

## Security Considerations
### Data Protection
- **Encryption**: Names encrypted with base64 + SALT
- **RLS**: Supabase Row Level Security enabled
- **HTTPS**: All API calls over HTTPS
- **Password Hashing**: bcryptjs with cost factor 10

### Vulnerabilities
- **XSS**: HTML escaping via `escHtml()` function
- **CSRF**: Supabase handles CSRF protection
- **SQL Injection**: Parameterized queries via Supabase client
- **Storage Exposure**: localStorage accessible to same origin

## Coding Style & Conventions
### JavaScript
- **No ES6+**: Uses `var` instead of `let/const`, no arrow functions
- **No Modules**: Global functions/objects, no import/export
- **Naming**: camelCase for functions/variables, PascalCase for constructors
- **Comments**: Minimal comments, code self-documenting

### HTML/CSS
- **Tailwind Classes**: Utility-first approach
- **BEM-like**: Not strict BEM, but descriptive class names
- **RTL Classes**: `text-right`, `flex-row-reverse` for Arabic layout
- **Dark/Light**: CSS variables with `.light` class toggle

### File Naming
- **JS Files**: Numbered prefix for load order (01-12)
- **CSS Files**: Descriptive names (app.css)
- **SQL Files**: Descriptive names (all_rpc_functions.sql)

## AI Context for Future Development
### Key Patterns to Follow
1. **State Management**: Use `D` object for dashboard state
2. **Event Delegation**: Attach events to parent containers
3. **Role Checks**: Always verify `Auth.user.role` before operations
4. **Encryption**: Use `SUPABASE_SERVICE.encrypt()`/`decrypt()` for sensitive data
5. **Toast Feedback**: Show success/error messages for all operations

### Common Tasks
- **Add New Status**: Update `_updateStatus()` in `10c-dashboard-rep.js`
- **Add New RPC**: Create SQL function, add to `04-supabase-service.js`
- **Add New Page**: Create `xx-page-name.js`, update `07-router.js`
- **Add New Icon**: Add SVG path to `08-icons.js`

### Debugging Tips
- **Console Logs**: Use `console.log('TAG:', data)` with unique tags
- **Network Tab**: Check Supabase API calls for errors
- **LocalStorage**: Inspect `courier_user` for auth state
- **RPC Errors**: Check Supabase dashboard for function errors

## Summary
A production-ready Arabic courier management SPA built with vanilla JavaScript and Supabase. Features role-based access control, real-time shipment tracking, financial calculations, and archive analysis. The app follows a modular architecture with clear separation of concerns, though it lacks TypeScript, tests, and CI/CD. Future improvements should focus on offline support, real-time updates, and mobile app development.

---

**Last Updated**: July 2024  
**Version**: 1.0.0  
**Maintainer**: Development Team
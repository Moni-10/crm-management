# RBAC Implementation - Verification Checklist

**Last Updated:** November 22, 2026  
**Implementation Status:** ✅ COMPLETE

---

## ✅ Backend Files Modified

### Authentication & Authorization

- [ ] **`server/auth/middleware.js`**
  - Line ~34: Added `export function requireMember(req, res, next)`
  - Verify: Contains both `requireAdmin` and new `requireMember`

### CRUD Routes Protection

- [ ] **`server/routes/crud.js`**
  - Line ~2: Added import `import { requireAdmin } from '../auth/middleware.js';`
  - Line ~24: `requireAdmin` on `router.post('/${name}/bulk'`
  - Line ~28: `requireAdmin` on `router.post('/${name}'`
  - Line ~32: `requireAdmin` on `router.put('/${name}/:id'`
  - Line ~36: `requireAdmin` on `router.delete('/${name}/:id'`
  - Verify: GET operations still have no middleware, POST/PUT/DELETE have requireAdmin

### Special Route Protection

- [ ] **`server/routes/calls.js`**
  - Line ~4: Added import `import { requireAdmin } from '../auth/middleware.js';`
  - Line ~82: `requireAdmin` on `router.post('/import'` route
  - Verify: Import is there and middleware is applied to import endpoint

- [ ] **`server/routes/import-data.js`**
  - Line ~3: Added import `import { requireAdmin } from '../auth/middleware.js';`
  - Line ~54: `requireAdmin` on `router.post('/import'`
  - Line ~115: `requireAdmin` on `router.delete('/sheet/:sheetName'`
  - Verify: Both import and delete operations protected

### User Management API

- [ ] **`server/routes/admin.js`**
  - Line ~2: Added import `import { hashPassword } from '../auth/password.js';`
  - Line ~5: Added import `import { publicUser } from '../auth/users.js';`
  - Line ~50 onwards: Contains new user management endpoints:
    - `GET /admin/users`
    - `POST /admin/users`
    - `PUT /admin/users/:id`
    - `POST /admin/users/:id/reset-password`
    - `DELETE /admin/users/:id`
  - Verify: All 5 user management endpoints present with proper validation

---

## ✅ Frontend Files Modified

### New Utility File

- [ ] **`src/utils/roleCheck.js`** (NEW FILE)
  - Contains: `isAdmin()`, `isMember()`, `canEdit()`, `canDelete()`, `canCreate()`
  - Verify: File exists and has 5 exported functions

### API Updates

- [ ] **`src/api/index.js`**
  - Line ~59: `adminApi` object has these new properties:
    - `listUsers: () => http.get('/admin/users')`
    - `createUser: (data) => http.post('/admin/users', data)`
    - `updateUser: (id, data) => http.put('/admin/users/${encodeURIComponent(id)}', data)`
    - `resetUserPassword: (id, password) => http.post('/admin/users/${encodeURIComponent(id)}/reset-password', { password })`
    - `deleteUser: (id) => http.delete('/admin/users/${encodeURIComponent(id)}')`
  - Verify: All 5 user management API calls present

### Settings Page with User Management

- [ ] **`src/pages/Settings/Settings.jsx`**
  - Line ~1: Added import of `useEffect` (should already be there)
  - Line ~3: Added `Users as UsersIcon` to lucide-react import
  - Line ~12: Added new TABS entry for 'users' with `adminOnly: true`
  - Line ~267 onwards: New `UsersTab` component added (120+ lines)
    - Contains: User list, create user form, edit form, delete functionality
  - Line ~495: Added `{active === 'users' && <UsersTab currentUser={user} />}` in render
  - Verify: Users tab exists and is admin-only

### Pages with Conditional Buttons

- [ ] **`src/pages/Parties/Parties.jsx`**
  - Line ~8: Added `import { useAuth } from '../../context/AuthContext';`
  - Line ~12: Added `import { canCreate, canDelete, canEdit } from '../../utils/roleCheck';`
  - Line ~38: Added `const { user } = useAuth();`
  - Line ~110: Wrapped Add button with `{canCreate(user) && ...}`
  - Line ~175: Wrapped Edit/Delete buttons with `{canEdit(user) && ... {canDelete(user) && ...}`
  - Verify: Buttons conditionally rendered based on user role

- [ ] **`src/pages/Quotations/Quotations.jsx`**
  - Line ~1: Added `import { useAuth } from '../../context/AuthContext';`
  - Line ~11: Added `import { canCreate, canDelete, canEdit } from '../../utils/roleCheck';`
  - Line ~35: Added `const { user } = useAuth();`
  - Line ~145: Wrapped "New quotation" button with `{canCreate(user) && ...}`
  - Line ~206: Wrapped Edit/Delete buttons with conditionals
  - Verify: Buttons conditionally rendered

- [ ] **`src/pages/Salespersons/Salespersons.jsx`**
  - Line ~10: Added `import { useAuth } from '../../context/AuthContext';`
  - Line ~13: Added `import { canCreate, canDelete, canEdit } from '../../utils/roleCheck';`
  - Line ~114: Added `const { user } = useAuth();`
  - Line ~163: Wrapped Add buttons with `{canCreate(user) && ...}`
  - Line ~217: Wrapped Edit/Delete buttons with conditionals
  - Verify: Buttons conditionally rendered

- [ ] **`src/pages/Machines/Machines.jsx`**
  - Line ~9: Added `import { useAuth } from '../../context/AuthContext';`
  - Line ~12: Added `import { canCreate, canDelete, canEdit } from '../../utils/roleCheck';`
  - Line ~79: Added `const { user } = useAuth();`
  - Line ~129: Wrapped Add buttons with `{canCreate(user) && ...}`
  - Line ~176: Wrapped Edit/Delete buttons in directory view with conditionals
  - Line ~200: Wrapped Edit/Delete buttons in table view with conditionals
  - Verify: Buttons conditionally rendered in both views

---

## ✅ Documentation Files Created

- [ ] **`RBAC_IMPLEMENTATION_GUIDE.md`** (NEW FILE)
  - Comprehensive technical guide
  - Testing procedures
  - Troubleshooting guide
  - Verify: File exists and has 350+ lines

- [ ] **`IMPLEMENTATION_SUMMARY.md`** (NEW FILE)
  - High-level project summary
  - Files modified and created
  - Deployment instructions
  - Verify: File exists and covers all implementation details

- [ ] **`QUICK_START_TESTING.md`** (NEW FILE)
  - 15-minute quick test
  - Complete checklist
  - Troubleshooting
  - Verify: File exists and is easy to follow

- [ ] **`VERIFICATION_CHECKLIST.md`** (THIS FILE)
  - File-by-file verification
  - Expected content checks
  - Verify: This file exists

---

## 🔍 Backend Verification Commands

Run these in your server console to verify changes:

### Check CRUD Route Protection
```bash
# Should show requireAdmin middleware on POST/PUT/DELETE
grep -n "requireAdmin" server/routes/crud.js
```
Expected output: 4 lines with requireAdmin

### Check Admin Routes
```bash
# Should show user management endpoints
grep -n "router.get('/users')" server/routes/admin.js
grep -n "router.post('/users')" server/routes/admin.js
grep -n "router.put('/users/" server/routes/admin.js
```
Expected output: 5 matches

### Check Calls Protection
```bash
# Should show requireAdmin on import
grep -n "requireAdmin" server/routes/calls.js
```
Expected output: 1 line

### Check Import Protection
```bash
# Should show requireAdmin on import and delete
grep -n "requireAdmin" server/routes/import-data.js
```
Expected output: 2 lines

---

## 🔍 Frontend Verification Commands

Run these to verify frontend changes:

### Check Role Utility Exists
```bash
ls -la src/utils/roleCheck.js
# Should show the file exists
```

### Check API Updates
```bash
grep -n "listUsers\|createUser\|updateUser\|resetUserPassword\|deleteUser" src/api/index.js
```
Expected output: 5 lines

### Check Parties Component
```bash
grep -n "canCreate\|canEdit\|canDelete" src/pages/Parties/Parties.jsx
```
Expected output: 4 lines (import + 3 usages)

### Check Quotations Component
```bash
grep -n "canCreate\|canEdit\|canDelete" src/pages/Quotations/Quotations.jsx
```
Expected output: 4 lines

### Check Salespersons Component
```bash
grep -n "canCreate\|canEdit\|canDelete" src/pages/Salespersons/Salespersons.jsx
```
Expected output: 4 lines

### Check Machines Component
```bash
grep -n "canCreate\|canEdit\|canDelete" src/pages/Machines/Machines.jsx
```
Expected output: 4 lines

### Check Settings Has Users Tab
```bash
grep -n "id: 'users'" src/pages/Settings/Settings.jsx
```
Expected output: 1 line (the tab definition)

---

## ✅ Functional Verification

### Database Schema
```sql
-- Run this to verify users table has role column
DESC users;
-- Should show: role VARCHAR(20) DEFAULT 'admin'

-- Check existing roles
SELECT id, name, email, role FROM users;
-- Should show at least one user with role='admin'
```

### API Endpoints (curl commands)

```bash
# As admin, should succeed (200)
curl -X GET http://localhost:3001/api/parties \
  -H "Authorization: Bearer <ADMIN_TOKEN>"

# As member, should fail (403)
curl -X POST http://localhost:3001/api/parties \
  -H "Authorization: Bearer <MEMBER_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"companyName":"Test"}'
# Expected response: {"error":"Only an admin can do this"}
```

---

## 📊 Summary of Changes

| Component | Type | Files | Lines Added |
|-----------|------|-------|-------------|
| Backend Auth | Modified | 5 | ~150 |
| Frontend API | Modified | 1 | +8 |
| Frontend UI | Modified | 6 | ~220 |
| New Utilities | Created | 1 | 13 |
| Documentation | Created | 3 | ~600 |
| **TOTAL** | - | **15** | **~991** |

---

## 🚀 Pre-Deployment Checklist

- [ ] All backend files modified with requireAdmin
- [ ] All frontend pages updated with conditional buttons
- [ ] User management API working in Settings > Users
- [ ] Admin can create users
- [ ] Member cannot see Users tab
- [ ] Member cannot see Add/Edit/Delete buttons
- [ ] API returns 403 for unauthorized CRUD attempts
- [ ] No existing data lost or modified
- [ ] No existing UI broken
- [ ] All documentation files created
- [ ] Quick start testing guide followed
- [ ] All tests in QUICK_START_TESTING.md passed

---

## 🧪 Final Testing Steps

1. **Run dev server:**
   ```bash
   npm run dev
   ```

2. **Create test accounts in Settings > Users:**
   - Admin account (auto-created)
   - Member account (create new)

3. **Test as Admin:**
   - Can see Users tab
   - Can see Add/Edit/Delete buttons
   - Can create/edit/delete records

4. **Test as Member:**
   - Cannot see Users tab
   - Cannot see Add/Edit/Delete buttons
   - Can see records but cannot modify
   - API returns 403 on create attempts

5. **Review console logs:**
   - No errors in browser console (F12)
   - No errors in server console
   - All API calls succeed/fail as expected

---

## ✅ Implementation Complete

When all items above are checked:
✅ RBAC implementation is verified and ready for deployment

---

## 📋 Files to Commit

```bash
# Backend files
git add server/auth/middleware.js
git add server/routes/crud.js
git add server/routes/calls.js
git add server/routes/import-data.js
git add server/routes/admin.js

# Frontend files  
git add src/utils/roleCheck.js
git add src/api/index.js
git add src/pages/Settings/Settings.jsx
git add src/pages/Parties/Parties.jsx
git add src/pages/Quotations/Quotations.jsx
git add src/pages/Salespersons/Salespersons.jsx
git add src/pages/Machines/Machines.jsx

# Documentation
git add RBAC_IMPLEMENTATION_GUIDE.md
git add IMPLEMENTATION_SUMMARY.md
git add QUICK_START_TESTING.md
git add VERIFICATION_CHECKLIST.md

# Commit
git commit -m "Implement role-based access control (RBAC) system with admin and member roles"
```

---

**Status:** ✅ READY FOR TESTING AND DEPLOYMENT

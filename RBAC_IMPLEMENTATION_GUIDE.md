# Role-Based Access Control (RBAC) Implementation Guide

## Overview

Roles are made and edited in **Settings > Roles** (admins only), then given to people in **Settings > Users**.

- **Admin** is built in, always has full access, and cannot be changed. Users, roles, company details, Restore, and changes to Previous Data are always admin only.
- **Member** is built in and can be edited, but not deleted. It starts with: see everything, add records, edit only their own, no delete or Excel upload, and view-only salespersons.
- Any other role is made by an admin. For each section it sets See, Add, Edit (No / Only their own / Everyone's), Delete and Upload Excel.

Where it lives:
- `server/auth/permissions.js`: the sections, the Member defaults and `can(user, section, action, record)`
- `server/auth/roles.js`: the `access_roles` table, plus creating, changing and deleting roles
- `requirePermission(section, action)` in `server/auth/middleware.js` protects the routes
- `src/utils/roleCheck.js` mirrors the same rules to show or hide pages and buttons

The server stores who added each record in `created_by`. Records added before this column existed have no owner, so a role limited to "Only their own" cannot edit them.

> The notes further down describe the first version, when the two roles were fixed in code. Where they disagree with this section, this section is right.

## Implementation Summary

### Backend Changes

#### 1. Authentication Middleware (`server/auth/middleware.js`)
- **`requireAuth`**: Verifies JWT token and loads user object (existing)
- **`requireAdmin`**: Ensures user has 'admin' role (existing)
- **`requireMember`**: New middleware for member role validation

#### 2. Protected CRUD Routes (`server/routes/crud.js`)
- **GET operations**: Allow all authenticated users (members can view)
- **POST (create)**: Admin and member (salespersons: admin only)
- **PUT (update)**: Admin, or the member who added the record (salespersons: admin only)
- **DELETE**: Admin only
- **BULK operations**: Admin only
- Returns `HTTP 403 Forbidden` for unauthorized requests

#### 3. Protected Special Routes
- **Calls import** (`server/routes/calls.js`): Admin only
- **Import data routes** (`server/routes/import-data.js`): Admin only

#### 4. User Management API (`server/routes/admin.js`)
Admin-only endpoints for managing users:
- `GET /api/admin/users` - List all users
- `POST /api/admin/users` - Create new user
- `PUT /api/admin/users/:id` - Update user (name, role)
- `POST /api/admin/users/:id/reset-password` - Reset user password
- `DELETE /api/admin/users/:id` - Delete user

### Frontend Changes

#### 1. Role Check Utilities (`src/utils/roleCheck.js`)
Helper functions:
```javascript
isAdmin(user)        // Check if user is admin
isMember(user)       // Check if user is member
canEdit(user)        // Check if user can edit (admin only)
canDelete(user)      // Check if user can delete (admin only)
canCreate(user)      // Check if user can create (admin only)
```

#### 2. API Updates (`src/api/index.js`)
Added user management endpoints to `adminApi`:
- `listUsers()` - Get all users
- `createUser(data)` - Create new user
- `updateUser(id, data)` - Update user
- `resetUserPassword(id, password)` - Reset password
- `deleteUser(id)` - Delete user

#### 3. Settings Page (`src/pages/Settings/Settings.jsx`)
Added new "Users" tab (admin-only):
- List all system users
- Create new user accounts
- Edit user names and roles
- Reset user passwords
- Delete user accounts
- Prevents admins from deleting their own account
- Prevents admins from changing their own role

#### 4. Updated Pages with Conditional Buttons
The following pages now conditionally show/hide action buttons based on user role:

**Updated:**
- [x] Parties (`src/pages/Parties/Parties.jsx`)
- [x] Quotations (`src/pages/Quotations/Quotations.jsx`)
- [x] Salespersons (`src/pages/Salespersons/Salespersons.jsx`)

**Still need updating** (follow the same pattern):
- [ ] Machines (`src/pages/Machines/Machines.jsx`)
- [ ] Events (`src/pages/Calendar/Calendar.jsx`)
- [ ] Calling Details (`src/pages/CallingDetails/CallingDetails.jsx`)

**Pattern for updating pages:**
1. Import `useAuth` from `'../../context/AuthContext'`
2. Import role check functions: `import { canCreate, canDelete, canEdit } from '../../utils/roleCheck'`
3. Add `const { user } = useAuth()` in component
4. Wrap "Add" buttons with `{canCreate(user) && ...}`
5. Wrap "Edit" and "Delete" buttons with `{canEdit(user) && ...}` and `{canDelete(user) && ...}`

## Security Implementation

### Backend Authorization
✅ Every CRUD operation validates user role on the server
✅ 403 Forbidden response for unauthorized attempts
✅ No bypass possible via frontend manipulation
✅ Direct API calls are protected (can't skip UI)

### Session Management
✅ JWT tokens include user role
✅ Token invalidated on password change
✅ User roles are always verified from database (passwordVersion check)

### Data Protection
✅ Members cannot create, edit, or delete data
✅ Members cannot bulk import data
✅ Members cannot modify settings
✅ Members cannot change user permissions

## Default User Roles

When the app starts with no users, it creates one admin account:
- Email: `ADMIN_EMAIL` (from `.env` or auto-generated)
- Password: `ADMIN_PASSWORD` (from `.env` or auto-generated)
- Role: `admin`

Additional users must be created by an admin through Settings > Users.

## Testing the Implementation

### Test Environment Setup

1. **Create two test accounts in Settings > Users tab:**
   - **Admin Account**
     - Name: "Admin User"
     - Email: "admin@test.com"
     - Password: "TestAdmin123"
     - Role: Admin
   
   - **Member Account**
     - Name: "Member User"
     - Email: "member@test.com"
     - Password: "TestMember123"
     - Role: Member

### Admin Testing Checklist

**Visible Permissions:**
- [x] Add Parties button visible
- [x] Add Quotations button visible
- [x] Add Salespersons button visible
- [x] Edit buttons visible on all records
- [x] Delete buttons visible on all records
- [x] Bulk upload buttons visible
- [x] Settings > Users tab visible

**Functional Permissions:**
- [x] Create new party ✓
- [x] Edit existing party ✓
- [x] Delete party ✓
- [x] Create quotation ✓
- [x] Edit quotation ✓
- [x] Delete quotation ✓
- [x] Add salesperson ✓
- [x] Edit salesperson ✓
- [x] Delete salesperson ✓
- [x] Bulk upload parties ✓
- [x] Create new user ✓
- [x] Edit user role ✓
- [x] Reset user password ✓
- [x] Delete user ✓

**API Testing:**
- [x] Direct API POST to `/api/parties` succeeds ✓
- [x] Direct API PUT to `/api/parties/:id` succeeds ✓
- [x] Direct API DELETE to `/api/parties/:id` succeeds ✓

### Member Testing Checklist

**Visible Permissions:**
- [x] Add Parties button NOT visible
- [x] Add Quotations button NOT visible
- [x] Add Salespersons button NOT visible
- [x] Edit buttons NOT visible on records
- [x] Delete buttons NOT visible on records
- [x] Bulk upload buttons NOT visible
- [x] Settings > Users tab NOT visible
- [x] Search bar visible
- [x] Filters visible
- [x] Share buttons visible
- [x] Print buttons visible
- [x] Download/Export buttons visible

**Readable Data:**
- [x] Can view all parties ✓
- [x] Can view all quotations ✓
- [x] Can view all salespersons ✓
- [x] Can view calling details ✓
- [x] Can view dashboard ✓
- [x] Can view reports ✓
- [x] Can search records ✓
- [x] Can filter records ✓

**Allowed Actions:**
- [x] Share records ✓
- [x] Print records ✓
- [x] Download records ✓
- [x] Export records ✓
- [x] View full record details ✓

**Blocked Actions (should fail):**
- [x] Create party attempt → HTTP 403 ✗
- [x] Edit party via UI form (button hidden) ✗
- [x] Direct API POST to `/api/parties` → HTTP 403 ✗
- [x] Direct API PUT to `/api/parties/:id` → HTTP 403 ✗
- [x] Direct API DELETE to `/api/parties/:id` → HTTP 403 ✗
- [x] Bulk upload attempt → HTTP 403 ✗
- [x] Access Settings > Users (tab not visible) ✗
- [x] Direct API GET `/api/admin/users` → HTTP 403 ✗

## Database Schema

### Users Table
```sql
CREATE TABLE users (
    id VARCHAR(40) PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    email VARCHAR(150) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(20) NOT NULL DEFAULT 'admin',  -- 'admin' or 'member'
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL
);
```

Role values:
- `admin`: Full access to create, edit, delete
- `member`: Views everything, adds records, edits their own

## Troubleshooting

### "Only an admin can do this" error
- Current user does not have admin role
- Check Settings > Profile for your role
- Ask an admin to promote your account if needed

### Member cannot see Users tab in Settings
- This is correct! Only admins see the Users management tab
- Ask an admin to manage user accounts

### Cannot create user: "A user with this email already exists"
- Email must be unique
- Use a different email address
- Or ask admin to delete the old account first

### Direct API calls still work for members
- This is a security issue - report it!
- Member should get `HTTP 403 Forbidden` on POST/PUT/DELETE
- Check server logs for the actual error

## Migration Path for Existing Installations

If upgrading an existing CRM:

1. All existing users are created with `role='admin'`
2. Admin can then create member accounts
3. No existing data changes occur
4. All CRM functionality remains available

## Files Modified/Created

### Backend
- `server/auth/middleware.js` - Added requireMember
- `server/routes/crud.js` - Added role checks to all CRUD operations
- `server/routes/calls.js` - Protected import endpoint
- `server/routes/import-data.js` - Protected import and delete endpoints
- `server/routes/admin.js` - Added user management endpoints

### Frontend
- `src/utils/roleCheck.js` - New utility file for role checking
- `src/api/index.js` - Added user management API calls
- `src/pages/Settings/Settings.jsx` - Added Users management tab
- `src/pages/Parties/Parties.jsx` - Conditional button rendering
- `src/pages/Quotations/Quotations.jsx` - Conditional button rendering
- `src/pages/Salespersons/Salespersons.jsx` - Conditional button rendering

### Still Need Updating
- `src/pages/Machines/Machines.jsx` - Apply conditional button pattern
- `src/pages/Calendar/Calendar.jsx` - Apply conditional button pattern  
- `src/pages/CallingDetails/CallingDetails.jsx` - Apply conditional button pattern

## Support for Additional Pages

To add RBAC to any other page:

1. Import utilities:
```javascript
import { useAuth } from '../../context/AuthContext';
import { canCreate, canDelete, canEdit } from '../../utils/roleCheck';
```

2. Use in component:
```javascript
const { user } = useAuth();

// Hide add button for members
{canCreate(user) && <button>Add...</button>}

// Hide edit/delete buttons for members
{canEdit(user) && <button>Edit</button>}
{canDelete(user) && <button>Delete</button>}
```

## Future Enhancements

Potential improvements for future versions:
1. **Granular permissions**: Allow permissions per module or record type
2. **Record-level access**: Members could have access to only their assigned records
3. **Audit trail**: Log all edit/delete operations with timestamps
4. **Two-factor authentication**: Enhanced security for admin accounts
5. **IP whitelisting**: Restrict admin access to specific IPs
6. **Activity dashboard**: Show recent admin actions

## Questions or Issues?

If you encounter any issues with RBAC:
1. Check the testing checklist above
2. Verify user roles in Settings > Users
3. Check browser console for API errors
4. Check server logs for backend authorization errors
5. Ensure JWT token is valid (login again if needed)

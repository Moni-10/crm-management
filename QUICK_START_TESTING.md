# Quick Start: Testing RBAC Implementation

## 🚀 Fast Track (15 Minutes)

### 1. Start the Server
```bash
npm run dev
```
Open http://localhost:5173

### 2. Login with Default Admin
Use credentials from your `.env` file or console output:
- Email: `ADMIN_EMAIL`
- Password: `ADMIN_PASSWORD`

### 3. Create Test Member Account
- Go to **Settings** (top right menu)
- Click **Users** tab (should be visible)
- Click **+ Add user** button
- Fill in:
  - Name: `Test Member`
  - Email: `member@test.com`
  - Password: `TestPass123`
  - Role: **Member** (dropdown)
- Click **Save user**

### 4. Quick Test as Admin
✅ Check these work:
- Go to **Parties** → Click **+ Add party** button (should be visible)
- Go to **Quotations** → Click **+ New quotation** button (should be visible)
- Go to **Machines** → Click **+ Add machine** button (should be visible)

### 5. Logout & Test as Member
- Click your name (top right) → **Log out**
- Login as: `member@test.com` / `TestPass123`

### 6. Quick Test as Member
✅ Verify these:
- Go to **Settings**
  - **NO "Users" tab** visible ✓
  - Profile tab visible ✓
- Go to **Parties**
  - **NO "+ Add party" button** ✓
  - **NO "Edit" or "Delete" buttons** on parties ✓
  - Can still see all parties ✓
  - Can still use search/filters ✓
- Go to **Quotations**
  - **NO "+ New quotation" button** ✓

### 7. API Test (Member Cannot Create)
Open browser DevTools (F12) → Console → Run:
```javascript
fetch('/api/parties', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer <your_token>' },
  body: JSON.stringify({ companyName: 'Test', partyName: 'Test', primaryMobile: '9999999999' })
}).then(r => r.json()).then(d => console.log(d))
```
Expected: `{ "error": "Only an admin can do this" }`

✅ **If you see the 403 error, RBAC is working!**

---

## 🔍 Complete Test Checklist

### Admin Account Tests

#### Visible Buttons
- [ ] Parties: "+ Add party" visible
- [ ] Parties: "Edit" buttons visible
- [ ] Parties: "Delete" buttons visible
- [ ] Quotations: "+ New quotation" visible
- [ ] Quotations: "Edit" buttons visible
- [ ] Quotations: "Delete" buttons visible
- [ ] Machines: "+ Add machine" visible
- [ ] Machines: "Edit" buttons visible
- [ ] Machines: "Delete" buttons visible
- [ ] Salespersons: "+ Add salesperson" visible
- [ ] Salespersons: "Edit" buttons visible
- [ ] Salespersons: "Delete" buttons visible
- [ ] Settings: "Users" tab visible
- [ ] Settings > Users: "+ Add user" button visible

#### Functional Tests (Admin Can Do All)
- [ ] Create a party
- [ ] Edit the party
- [ ] Delete the party
- [ ] Create a quotation
- [ ] Edit the quotation
- [ ] Delete the quotation
- [ ] Bulk upload parties (if file available)
- [ ] Create a salesperson
- [ ] Edit the salesperson
- [ ] Delete the salesperson
- [ ] Create a machine
- [ ] Edit the machine
- [ ] Delete the machine
- [ ] Create a new user (name: "Test User 2", email: "test2@email.com", role: Admin)
- [ ] Edit the new user (change name to "Updated Name")
- [ ] Reset user password
- [ ] Delete the user
- [ ] All pages show data, search works, filters work
- [ ] Export buttons work
- [ ] Print buttons work
- [ ] Share buttons work

### Member Account Tests

#### Hidden Buttons
- [ ] Parties: **NO** "+ Add party" button
- [ ] Parties: **NO** "Edit" buttons
- [ ] Parties: **NO** "Delete" buttons
- [ ] Quotations: **NO** "+ New quotation" button
- [ ] Quotations: **NO** "Edit" buttons
- [ ] Quotations: **NO** "Delete" buttons
- [ ] Machines: **NO** "+ Add machine" button
- [ ] Machines: **NO** "Edit" buttons
- [ ] Machines: **NO** "Delete" buttons
- [ ] Salespersons: **NO** "+ Add salesperson" button
- [ ] Salespersons: **NO** "Edit" buttons
- [ ] Salespersons: **NO** "Delete" buttons
- [ ] Settings: **NO** "Users" tab visible
- [ ] Settings: **NO** "Company" tab visible
- [ ] Settings: **NO** "Data" tab visible

#### Read Access (Member Can Do These)
- [ ] View all parties
- [ ] Search parties
- [ ] Filter parties
- [ ] View party details
- [ ] Share a party
- [ ] Print a party
- [ ] Download a party
- [ ] Export parties to Excel
- [ ] View all quotations
- [ ] Search quotations
- [ ] Filter quotations
- [ ] View quotation details
- [ ] Print quotation
- [ ] Share quotation
- [ ] Download quotation
- [ ] Export quotations
- [ ] View all salespersons
- [ ] View all machines
- [ ] View all events/calls
- [ ] View dashboard
- [ ] View reports
- [ ] Can view and edit own profile
- [ ] Can change own password

#### Blocked Actions (Member CANNOT Do)
- [ ] Create party → Should show error or button doesn't exist
- [ ] Edit party → Should show error or button doesn't exist
- [ ] Delete party → Should show error or button doesn't exist
- [ ] Create quotation → Should show error or button doesn't exist
- [ ] Bulk upload → Should show error or button doesn't exist
- [ ] Try direct API POST to /api/parties → Should get 403
- [ ] Try direct API PUT to /api/parties/:id → Should get 403
- [ ] Try direct API DELETE to /api/parties/:id → Should get 403
- [ ] Try to access /api/admin/users → Should get 403
- [ ] Try to create a user → Should show error or option not available

---

## 📊 Expected Results Summary

### Admin Should See:
```
✅ All "Add", "Edit", "Delete" buttons visible
✅ Settings > Users tab visible
✅ Can perform all CRUD operations
✅ Can manage other users
✅ Can access all settings
```

### Member Should See:
```
✅ No "Add", "Edit", "Delete" buttons
✅ No Settings > Users tab
✅ Can view all data
✅ Can search/filter/sort
✅ Can share/print/download/export
❌ Cannot create/edit/delete anything
❌ Cannot access user management
```

---

## 🐛 If Something Isn't Working

### Admin cannot see Users tab
1. Check you're logged in as admin (Settings > Profile, Role should say "Admin")
2. Reload the page (Ctrl+F5)
3. Check browser console for errors (F12)

### Member can still see Add buttons
1. Logout and login again (session might be cached)
2. Hard refresh browser (Ctrl+F5)
3. Check browser console for errors

### Member can still create records
1. Backend might not have restarted - restart server: `npm run dev`
2. Try the API test above to confirm 403 error
3. Check server console for error logs

### "Only an admin can do this" error when admin tries to create
1. Check your role in Settings > Profile (should be "Admin")
2. Reload page
3. Check server console for database connection issues

### Users tab shows but can't create user
1. Check if you get validation errors
2. Try a different email
3. Check server logs for database errors

### Password reset doesn't work
1. Try a password with 8+ characters
2. Check server logs
3. Verify database has users table

---

## 📋 Files Modified (For Reference)

### Backend Authorization
- ✅ `server/auth/middleware.js` - Role checking
- ✅ `server/routes/crud.js` - Protected CRUD endpoints
- ✅ `server/routes/calls.js` - Protected import
- ✅ `server/routes/import-data.js` - Protected import
- ✅ `server/routes/admin.js` - User management API

### Frontend UI
- ✅ `src/api/index.js` - User management API calls
- ✅ `src/utils/roleCheck.js` - Helper functions
- ✅ `src/pages/Settings/Settings.jsx` - Users tab
- ✅ `src/pages/Parties/Parties.jsx` - Conditional buttons
- ✅ `src/pages/Quotations/Quotations.jsx` - Conditional buttons
- ✅ `src/pages/Salespersons/Salespersons.jsx` - Conditional buttons
- ✅ `src/pages/Machines/Machines.jsx` - Conditional buttons

---

## ✨ Success Criteria

✅ **Admin:**
- Can create records
- Can edit records
- Can delete records
- Can manage users
- Can access all settings

✅ **Member:**
- Cannot create records (blocked on backend)
- Cannot edit records (blocked on backend)
- Cannot delete records (blocked on backend)
- Cannot see user management
- Can view all data
- Can search/filter
- Can share/print/download/export

✅ **System:**
- No existing data lost
- No existing UI broken
- No performance degradation
- All pages function normally
- Responsive on mobile

---

## 🎓 Learning Resources

For more details, see:
- **IMPLEMENTATION_SUMMARY.md** - What was implemented and why
- **RBAC_IMPLEMENTATION_GUIDE.md** - Complete technical guide
- **src/utils/roleCheck.js** - How role checking works

---

## ✅ Ready to Deploy?

Once all tests pass:
1. Create production backup of database
2. Build frontend: `npm run build`
3. Deploy to your server
4. Create admin and member accounts for your team
5. Share credentials securely

---

## 🆘 Still Need Help?

1. Check if error is in browser console (F12)
2. Check if error is in server console
3. Review RBAC_IMPLEMENTATION_GUIDE.md troubleshooting section
4. Verify all files were updated correctly
5. Try restarting: Stop server (Ctrl+C) and run `npm run dev` again

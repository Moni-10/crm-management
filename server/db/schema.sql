CREATE TABLE IF NOT EXISTS salespersons (
    id VARCHAR(40) PRIMARY KEY,
    full_name VARCHAR(150) NOT NULL,
    nickname VARCHAR(100) NULL,
    mobile VARCHAR(255) NOT NULL,
    email VARCHAR(500) NULL,
    department VARCHAR(100) NULL,
    employee_id VARCHAR(50) NULL,
    sort_order INT NULL,
    team_lead VARCHAR(40) NULL,
    hidden TINYINT(1) NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    INDEX idx_sp_name (full_name),
    INDEX idx_sp_mobile (mobile)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS parties (
    id VARCHAR(40) PRIMARY KEY,
    company_name VARCHAR(200) NOT NULL,
    party_name VARCHAR(150) NOT NULL,
    party_nickname VARCHAR(100) NULL,
    primary_mobile VARCHAR(20) NOT NULL,
    alternative_mobile VARCHAR(255) NULL,
    whatsapp_number VARCHAR(255) NULL,
    email VARCHAR(500) NULL,
    party_type VARCHAR(30) NOT NULL DEFAULT 'Customer',
    assigned_salesperson VARCHAR(40) NULL,
    party_status VARCHAR(30) NOT NULL DEFAULT 'Active',
    follow_up_date DATE NULL,
    full_address TEXT NULL,
    area VARCHAR(100) NULL,
    city VARCHAR(100) NULL,
    district VARCHAR(100) NULL,
    state VARCHAR(100) NULL,
    pincode VARCHAR(10) NULL,
    location_name VARCHAR(200) NULL,
    maps_url TEXT NULL,
    latitude DECIMAL(10,7) NULL,
    longitude DECIMAL(10,7) NULL,
    client_requirements TEXT NULL,
    remarks TEXT NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    INDEX idx_party_company (company_name),
    INDEX idx_party_mobile (primary_mobile),
    INDEX idx_party_city (city),
    CONSTRAINT fk_party_salesperson FOREIGN KEY (assigned_salesperson)
        REFERENCES salespersons(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS machines (
    id VARCHAR(40) PRIMARY KEY,
    name VARCHAR(200) NOT NULL,
    category VARCHAR(100) NULL,
    model VARCHAR(100) NULL,
    quantity INT NOT NULL DEFAULT 1,
    purchase_date DATE NULL,
    party_id VARCHAR(40) NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    INDEX idx_machine_party (party_id),
    CONSTRAINT fk_machine_party FOREIGN KEY (party_id)
        REFERENCES parties(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS quotations (
    id VARCHAR(40) PRIMARY KEY,
    quotation_number VARCHAR(50) NOT NULL,
    quotation_date DATE NULL,
    party_id VARCHAR(40) NULL,
    company_name VARCHAR(200) NULL,
    party_name VARCHAR(150) NULL,
    salesperson_name VARCHAR(150) NULL,
    mobile VARCHAR(255) NULL,
    address TEXT NULL,
    gst_tax DECIMAL(6,2) NOT NULL DEFAULT 0,
    payment_terms TEXT NULL,
    delivery_terms TEXT NULL,
    notes TEXT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'Draft',
    total_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    UNIQUE KEY uq_quotation_number (quotation_number),
    INDEX idx_quotation_party (party_id),
    CONSTRAINT fk_quotation_party FOREIGN KEY (party_id)
        REFERENCES parties(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS quotation_items (
    id INT AUTO_INCREMENT PRIMARY KEY,
    quotation_id VARCHAR(40) NOT NULL,
    position INT NOT NULL DEFAULT 0,
    machine_name VARCHAR(200) NULL,
    machine_model VARCHAR(100) NULL,
    specifications TEXT NULL,
    quantity DECIMAL(10,2) NOT NULL DEFAULT 1,
    unit_price DECIMAL(14,2) NOT NULL DEFAULT 0,
    amount DECIMAL(14,2) NOT NULL DEFAULT 0,
    CONSTRAINT fk_item_quotation FOREIGN KEY (quotation_id)
        REFERENCES quotations(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS events (
    id VARCHAR(40) PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    `date` DATE NOT NULL,
    event_type VARCHAR(30) NOT NULL DEFAULT 'meeting',
    status VARCHAR(30) NOT NULL DEFAULT 'scheduled',
    party_id VARCHAR(40) NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    INDEX idx_event_date (`date`),
    CONSTRAINT fk_event_party FOREIGN KEY (party_id)
        REFERENCES parties(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS activity (
    id VARCHAR(40) PRIMARY KEY,
    type VARCHAR(50) NOT NULL,
    description TEXT NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    INDEX idx_activity_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS users (
    id VARCHAR(40) PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    email VARCHAR(150) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(20) NOT NULL DEFAULT 'admin',
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    UNIQUE KEY uq_user_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Rows of the Excel sheets imported in Old Party Data. `data` is JSON kept as text: a JSON column would reorder the sheet's columns.
CREATE TABLE IF NOT EXISTS imported_data (
    id VARCHAR(40) PRIMARY KEY,
    sheet_name VARCHAR(300) NOT NULL,
    `row_number` INT NOT NULL,
    data LONGTEXT NOT NULL,
    search_text LONGTEXT NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    INDEX idx_sheet (sheet_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- The same for New Party Data.
CREATE TABLE IF NOT EXISTS new_party_data (
    id VARCHAR(40) PRIMARY KEY,
    sheet_name VARCHAR(300) NOT NULL,
    `row_number` INT NOT NULL,
    data LONGTEXT NOT NULL,
    search_text LONGTEXT NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    INDEX idx_sheet (sheet_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Pictures and files added to one row of Old or New Party Data, as JSON text split into parts (MySQL's packet limit).
CREATE TABLE IF NOT EXISTS party_row_files (
    row_id VARCHAR(40) NOT NULL,
    part_no INT NOT NULL,
    data MEDIUMBLOB NOT NULL,
    PRIMARY KEY (row_id, part_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Roles made in Settings > Roles. users.role holds the id. "admin" is built in and not stored here.
CREATE TABLE IF NOT EXISTS access_roles (
    id VARCHAR(20) PRIMARY KEY,
    name VARCHAR(60) NOT NULL,
    permissions TEXT NOT NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    UNIQUE KEY uq_access_role_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS company (
    id TINYINT PRIMARY KEY,
    name VARCHAR(200) NOT NULL,
    short_name VARCHAR(20) NOT NULL DEFAULT '',
    tagline TEXT NULL,
    address TEXT NULL,
    phones TEXT NULL,
    email VARCHAR(500) NULL,
    website VARCHAR(200) NULL,
    gstin VARCHAR(30) NULL,
    iec VARCHAR(30) NULL,
    logo MEDIUMTEXT NULL,
    updated_at DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Calling Data: one row per phone call. Party is free text so Excel sheets import even when the party is not in the CRM yet.
CREATE TABLE IF NOT EXISTS calls (
    id VARCHAR(40) PRIMARY KEY,
    party_name VARCHAR(200) NOT NULL,
    nickname VARCHAR(150) NULL,
    contact_person VARCHAR(150) NULL,
    mobile VARCHAR(255) NULL,
    whatsapp VARCHAR(255) NULL,
    email VARCHAR(500) NULL,
    website VARCHAR(500) NULL,
    city VARCHAR(100) NULL,
    state VARCHAR(100) NULL,
    address TEXT NULL,
    call_date DATE NULL,
    visit_date VARCHAR(500) NULL,
    call_time VARCHAR(8) NULL,
    duration INT NULL,
    machine_interest VARCHAR(500) NULL,
    visited_by VARCHAR(150) NULL,
    price_images LONGTEXT NULL,
    sir_images LONGTEXT NULL,
    machine_number VARCHAR(100) NULL,
    requirement TEXT NULL,
    call_type VARCHAR(30) NOT NULL DEFAULT 'Follow-up',
    handled_by VARCHAR(150) NULL,
    notes TEXT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'completed',
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    INDEX idx_call_date (call_date),
    INDEX idx_call_city (city),
    INDEX idx_call_party (party_name),
    INDEX idx_call_mobile (mobile)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS website_enquiries (
    id VARCHAR(40) PRIMARY KEY,
    sno INT NULL,
    response VARCHAR(150) NULL,
    enquiry_date VARCHAR(100) NULL,
    name VARCHAR(200) NULL,
    machine VARCHAR(255) NULL,
    location VARCHAR(255) NULL,
    contact_no VARCHAR(255) NULL,
    salesperson VARCHAR(150) NULL,
    noted TEXT NULL,
    company VARCHAR(255) NULL,
    nickname VARCHAR(150) NULL,
    whatsapp TEXT NULL,
    email TEXT NULL,
    website TEXT NULL,
    address TEXT NULL,
    state VARCHAR(100) NULL,
    visited_by VARCHAR(150) NULL,
    visits TEXT NULL,
    notes TEXT NULL,
    files_count INT NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    INDEX idx_enquiry_sno (sno)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Pictures and files of a website enquiry, in parts (see server/lib/row-files.js)
CREATE TABLE IF NOT EXISTS enquiry_files (
    row_id VARCHAR(40) NOT NULL,
    part_no INT NOT NULL,
    data MEDIUMBLOB NOT NULL,
    PRIMARY KEY (row_id, part_no),
    FOREIGN KEY (row_id) REFERENCES website_enquiries (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS websites (
    id VARCHAR(40) PRIMARY KEY,
    name VARCHAR(200) NOT NULL,
    url VARCHAR(500) NULL,
    renewal_date DATE NULL,
    notes TEXT NULL,
    created_by VARCHAR(40) NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS party_visits (
    id VARCHAR(40) PRIMARY KEY,
    sno INT NULL,
    name VARCHAR(200) NOT NULL,
    salesperson VARCHAR(150) NULL,
    visit_date DATE NOT NULL,
    visit_time VARCHAR(5) NULL,
    mobile VARCHAR(255) NOT NULL,
    whatsapp VARCHAR(255) NULL,
    email VARCHAR(500) NULL,
    location VARCHAR(500) NULL,
    photo MEDIUMTEXT NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    INDEX idx_visit_date (visit_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS visiting_cards (
    id VARCHAR(40) PRIMARY KEY,
    name VARCHAR(150) NULL,
    company VARCHAR(200) NULL,
    details TEXT NULL,
    notes TEXT NULL,
    front_image MEDIUMTEXT NULL,
    back_image MEDIUMTEXT NULL,
    created_by VARCHAR(40) NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Price lists and quotations uploaded with a visiting card. The content is split into parts to stay under MySQL's packet limit.
CREATE TABLE IF NOT EXISTS visiting_card_files (
    id VARCHAR(40) PRIMARY KEY,
    card_id VARCHAR(40) NOT NULL,
    kind VARCHAR(20) NOT NULL,
    name VARCHAR(255) NOT NULL,
    mime VARCHAR(120) NOT NULL,
    size INT NOT NULL,
    created_at DATETIME NOT NULL,
    CONSTRAINT fk_card_file FOREIGN KEY (card_id) REFERENCES visiting_cards(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS visiting_card_file_parts (
    file_id VARCHAR(40) NOT NULL,
    part_no INT NOT NULL,
    data MEDIUMBLOB NOT NULL,
    PRIMARY KEY (file_id, part_no),
    CONSTRAINT fk_card_file_part FOREIGN KEY (file_id) REFERENCES visiting_card_files(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- The company's own websites (Our Websites page). Filled with the defaults on first start; admins change it.
CREATE TABLE IF NOT EXISTS our_websites (
    id VARCHAR(40) PRIMARY KEY,
    name VARCHAR(200) NOT NULL,
    url VARCHAR(500) NOT NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Complete quotations kept as formats (Quotations > All formats) and the price lists (Price List page).
CREATE TABLE IF NOT EXISTS quotation_library (
    id VARCHAR(40) PRIMARY KEY,
    category VARCHAR(60) NOT NULL,
    title VARCHAR(255) NOT NULL,
    customer TEXT NULL,
    source_file VARCHAR(255) NULL,
    currency VARCHAR(5) NULL,
    amount DECIMAL(15,2) NULL,
    position INT NULL,
    body MEDIUMTEXT NOT NULL,
    created_by VARCHAR(40) NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    INDEX idx_library_position (position)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS price_lists (
    id VARCHAR(40) PRIMARY KEY,
    category VARCHAR(60) NOT NULL,
    title VARCHAR(255) NOT NULL,
    price_set VARCHAR(60) NULL,
    source_file VARCHAR(255) NULL,
    list_date DATE NULL,
    position INT NULL,
    body MEDIUMTEXT NOT NULL,
    created_by VARCHAR(40) NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    INDEX idx_price_list_position (position)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

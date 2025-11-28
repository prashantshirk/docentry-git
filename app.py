from flask import Flask, render_template, request, jsonify, send_file, session, redirect, url_for
import pandas as pd
from datetime import datetime
import os
import gspread
from google.oauth2.service_account import Credentials
import json
from werkzeug.security import generate_password_hash, check_password_hash
from functools import wraps
import pandas as pd
from datetime import datetime
import os
import gspread
from google.oauth2.service_account import Credentials
import json

app = Flask(__name__)
app.secret_key = os.getenv("SECRET_KEY", "super_secret_key_change_this") # Required for session

# --- Google Sheets Configuration for Vercel ---
# This code is designed to run on Vercel by reading the environment variable.

patients_sheet = None
users_sheet = None
visits_sheet = None
appointments_sheet = None
messages_sheet = None

def get_or_create_worksheet(spreadsheet, title, headers):
    try:
        worksheet = spreadsheet.worksheet(title)
    except gspread.exceptions.WorksheetNotFound:
        worksheet = spreadsheet.add_worksheet(title=title, rows=100, cols=20)
        worksheet.append_row(headers)
    return worksheet


try:
    print("Attempting to connect to Google Sheets using environment variables...")
    
    # Define the scope for the APIs
    SCOPE = [
        "https://www.googleapis.com/auth/spreadsheets",
        "https://www.googleapis.com/auth/drive.file"
    ]
    
    # Get credentials from Vercel Environment Variable
    creds_json_str = os.getenv("GOOGLE_CREDENTIALS_JSON")
    
    if creds_json_str:
        creds_dict = json.loads(creds_json_str)
        creds = Credentials.from_service_account_info(creds_dict, scopes=SCOPE)
    else:
        # Fallback for local development
        print("Env var not found. Checking for local credentials file...")
        local_creds_file = "patient-app-backend-b56334f48a1b.json"
        if os.path.exists(local_creds_file):
            creds = Credentials.from_service_account_file(local_creds_file, scopes=SCOPE)
        else:
            raise ValueError("Credentials not found. Set GOOGLE_CREDENTIALS_JSON or place 'patient-app-backend-b56334f48a1b.json' in the root.")
    
    # Authorize the client
    client = gspread.authorize(creds)
    
    # --- FINAL VERSION: Open the Google Sheet by its ID ---
    SPREADSHEET_ID = os.getenv("SPREADSHEET_ID")
    
    if SPREADSHEET_ID:
        spreadsheet = client.open_by_key(SPREADSHEET_ID)
    else:
        print("SPREADSHEET_ID env var not set. Attempting to open by name 'Hospital Patient Data'...")
        try:
            spreadsheet = client.open("Hospital Patient Data")
        except gspread.exceptions.SpreadsheetNotFound:
             print("Spreadsheet 'Hospital Patient Data' not found. Please set SPREADSHEET_ID or create the sheet.")
             raise

    # Initialize Sheets
    # 1. Patients Sheet
    patients_sheet = get_or_create_worksheet(spreadsheet, "Patients", ["id", "name", "age", "phone", "address", "problems", "last_visit"])
    
    # 2. Users Sheet (for Auth)
    users_sheet = get_or_create_worksheet(spreadsheet, "Users", ["username", "password_hash", "role"])
    
    # 3. Visits Sheet (for Medical History)
    visits_sheet = get_or_create_worksheet(spreadsheet, "Visits", ["visit_id", "patient_id", "date", "diagnosis", "prescription", "notes", "doctor_name"])

    # 4. Appointments Sheet
    appointments_sheet = get_or_create_worksheet(spreadsheet, "Appointments", ["appt_id", "patient_id", "patient_name", "date", "time", "status", "notes"])

    # 5. Messages Sheet (for Chat)
    messages_sheet = get_or_create_worksheet(spreadsheet, "Messages", ["msg_id", "patient_id", "sender", "content", "timestamp"])
    
    # Check if default admin exists, if not create it
    existing_users = users_sheet.get_all_records()
    if not any(u['username'] == 'admin' for u in existing_users):
        admin_pass = generate_password_hash("admin123")
        users_sheet.append_row(["admin", admin_pass, "admin"])
        print("Created default admin user.")
    
    print("--- SUCCESS! --- Successfully connected to Google Sheets.")

except Exception as e:
    # If connection fails, print the error. This helps in debugging.
    print(f"CRITICAL ERROR connecting to Google Sheets: {e}")


# --- Caching Layer ---
import time

class DataCache:
    def __init__(self, ttl_seconds=5):
        self._cache = {}
        self._ttl = ttl_seconds

    def get(self, key, fetch_func):
        """
        Returns cached data if valid, otherwise fetches new data.
        key: Unique identifier for the data (e.g., 'patients_all')
        fetch_func: Function to call if cache is stale/missing
        """
        now = time.time()
        if key in self._cache:
            data, timestamp = self._cache[key]
            if now - timestamp < self._ttl:
                return data
        
        # Fetch new data
        print(f"[CACHE] Fetching fresh data for: {key}")
        data = fetch_func()
        self._cache[key] = (data, now)
        return data

    def invalidate(self, key):
        """Removes a specific key from the cache."""
        if key in self._cache:
            print(f"[CACHE] Invalidating: {key}")
            del self._cache[key]
            
    def invalidate_all(self):
        self._cache = {}

# Initialize Cache
data_cache = DataCache(ttl_seconds=5)

# --- Diagnostic & Setup Routes ---

@app.route('/health')
def health_check():
    """Checks the health of the application and database connections."""
    status = {
        'status': 'ok',
        'database': 'connected',
        'sheets': {}
    }
    
    try:
        if not patients_sheet:
            status['status'] = 'error'
            status['database'] = 'disconnected'
            return jsonify(status), 500
            
        # Check each sheet
        sheets_to_check = {
            'Patients': patients_sheet,
            'Users': users_sheet,
            'Visits': visits_sheet,
            'Appointments': appointments_sheet,
            'Messages': messages_sheet
        }
        
        for name, sheet in sheets_to_check.items():
            try:
                if sheet:
                    sheet.get_all_records() # Try to read
                    status['sheets'][name] = 'ok'
                else:
                    status['sheets'][name] = 'missing_object'
                    status['status'] = 'warning'
            except Exception as e:
                status['sheets'][name] = f'error: {str(e)}'
                status['status'] = 'error'
                
    except Exception as e:
        status['status'] = 'critical_error'
        status['error'] = str(e)
        return jsonify(status), 500
        
    return jsonify(status)

@app.route('/setup_db')
def setup_database():
    """Ensures all required sheets and headers exist."""
    if not spreadsheet:
        return jsonify({'success': False, 'message': 'Spreadsheet connection failed'}), 500
        
    results = {}
    
    # Define schemas
    schemas = {
        "Patients": ["id", "name", "age", "phone", "address", "problems", "last_visit", "password_hash"],
        "Users": ["username", "password_hash", "role"],
        "Visits": ["visit_id", "patient_id", "date", "diagnosis", "prescription", "notes", "doctor_name"],
        "Appointments": ["appt_id", "patient_id", "patient_name", "date", "time", "status", "notes", "doctor", "issue"],
        "Messages": ["msg_id", "patient_id", "sender", "content", "timestamp"]
    }
    
    try:
        for title, headers in schemas.items():
            try:
                try:
                    ws = spreadsheet.worksheet(title)
                    results[title] = 'Exists'
                    # Check headers (optional, but good for verification)
                    current_headers = ws.row_values(1)
                    if len(current_headers) < len(headers):
                        # Update headers if missing
                        ws.resize(cols=len(headers))
                        for i, h in enumerate(headers):
                            if i >= len(current_headers):
                                ws.update_cell(1, i+1, h)
                        results[title] = 'Updated Headers'
                except gspread.exceptions.WorksheetNotFound:
                    ws = spreadsheet.add_worksheet(title=title, rows=100, cols=20)
                    ws.append_row(headers)
                    results[title] = 'Created'
            except Exception as e:
                results[title] = f'Error: {str(e)}'
                
        return jsonify({'success': True, 'results': results})
        
    except Exception as e:
        return jsonify({'success': False, 'message': f'Setup failed: {str(e)}'}), 500

# --- Flask Routes ---

# --- Auth Decorator ---
def login_required(f):
    @wraps(f)
    def decorated_function(*args, **kwargs):
        if 'user' not in session:
            return redirect(url_for('login_page'))
        return f(*args, **kwargs)
    return decorated_function

def patient_login_required(f):
    @wraps(f)
    def decorated_function(*args, **kwargs):
        if 'patient_id' not in session:
            return redirect(url_for('patient_login_page'))
        return f(*args, **kwargs)
    return decorated_function

# --- Flask Routes ---

@app.route('/login', methods=['GET', 'POST'])
def login_page():
    if request.method == 'GET':
        return render_template('login.html')
    
    data = request.get_json()
    username = data.get('username')
    password = data.get('password')
    
    if not users_sheet:
        return jsonify({'success': False, 'message': 'Database error'}), 500

    try:
        records = users_sheet.get_all_records()
        user = next((u for u in records if u['username'] == username), None)
        
        if user and check_password_hash(user['password_hash'], password):
            session['user'] = username
            session['role'] = user['role']
            return jsonify({'success': True})
        else:
            return jsonify({'success': False, 'message': 'Invalid credentials'}), 401
    except Exception as e:
        print(f"Login error: {e}")
        return jsonify({'success': False, 'message': 'Login failed'}), 500

@app.route('/logout')
def logout():
    session.clear()
    return redirect(url_for('login_page'))

@app.route('/')
@login_required
def home():
    # The frontend remains the same
    return render_template('index.html')

@app.route('/add_patient', methods=['POST'])
@login_required
def add_patient():
    if not patients_sheet:
        return jsonify({'success': False, 'message': 'Server error: Could not connect to the database.'}), 500

    try:
        data = request.get_json()
        # Use .get() to safely check for patient_id, allowing it to be optional
        patient_id = data.get('patient_id') 

        # --- UPDATE EXISTING PATIENT ---
        if patient_id:
            try:
                # Find the patient's row using their ID in the first column
                cell = patients_sheet.find(str(patient_id), in_column=1)
                
                # Get existing data and update fields
                existing_problems = patients_sheet.cell(cell.row, 6).value  # Column 6: problems
                new_problems = data.get('problems', '')
                
                # Combine old and new problems
                updated_problems = f"{existing_problems}, {new_problems}" if existing_problems else new_problems
                
                # Update address if provided
                if 'address' in data:
                    patients_sheet.update_cell(cell.row, 5, data['address'])  # Column 5: address
                
                # Update problems and last_visit
                patients_sheet.update_cell(cell.row, 6, updated_problems)  # Column 6: problems
                patients_sheet.update_cell(cell.row, 7, datetime.now().strftime('%Y-%m-%d'))  # Column 7: last_visit
                
                # INVALIDATE CACHE
                data_cache.invalidate('patients_all')
                
                return jsonify({
                    'success': True,
                    'message': f"Patient ID {patient_id} updated successfully."
                })

            except gspread.exceptions.CellNotFound:
                # This error occurs if the find() method doesn't find the ID
                return jsonify({'success': False, 'message': f"Update failed: Patient ID {patient_id} not found."}), 404
        
        # --- CREATE NEW PATIENT ---
        else:
            # For new patients, name, age, and problems are required
            if not all(key in data for key in ['name', 'age', 'problems']):
                return jsonify({'success': False, 'message': 'Name, Age, and Problems are required for new patients.'}), 400

            # Get all records to determine the next patient_id - CACHED READ
            all_records = data_cache.get('patients_all', lambda: patients_sheet.get_all_records())
            # The new ID is the number of header rows (1) + number of data rows
            next_id = len(all_records) + 1
            
            # Create the new row to be added
            new_row = [
                next_id,
                data['name'],
                data['age'],
                data.get('phone', ''),  # Phone number (optional)
                data.get('address', ''),  # Address (optional)
                data['problems'],
                datetime.now().strftime('%Y-%m-%d')
            ]
            
            # Append the new row to the sheet
            patients_sheet.append_row(new_row)
            
            # INVALIDATE CACHE
            data_cache.invalidate('patients_all')
            
            return jsonify({
                'success': True,
                'message': f"New patient added successfully! Patient ID: {next_id}",
                'patient_id': next_id
            })

    except Exception as e:
        print(f"Error in /add_patient: {str(e)}")
        return jsonify({'success': False, 'message': 'An unexpected server error occurred.'}), 500

@app.route('/patient/send_message', methods=['POST'])
@patient_login_required
def patient_send_message():
    if not messages_sheet:
        return jsonify({'success': False, 'message': 'Database error'}), 500
        
    try:
        data = request.get_json()
        content = data.get('content')
        
        if not content:
            return jsonify({'success': False, 'message': 'Message cannot be empty'}), 400
            
        # CACHED READ
        all_msgs = data_cache.get('messages_all', lambda: messages_sheet.get_all_records())
        next_id = len(all_msgs) + 1
        
        new_msg = [
            next_id,
            session['patient_id'],
            'patient', # sender
            content,
            datetime.now().strftime('%Y-%m-%d %H:%M:%S')
        ]
        
        messages_sheet.append_row(new_msg)
        
        # INVALIDATE CACHE
        data_cache.invalidate('messages_all')
        
        return jsonify({'success': True})
        
    except Exception as e:
        print(f"Error sending message: {e}")
        return jsonify({'success': False, 'message': 'Error sending message'}), 500

# --- Patient Auth Routes ---

@app.route('/patient/login', methods=['GET', 'POST'])
def patient_login_page():
    if request.method == 'GET':
        return render_template('patient_login.html')
    
    data = request.get_json()
    patient_id = data.get('patient_id')
    password = data.get('password')
    
    if not patients_sheet:
        return jsonify({'success': False, 'message': 'Database error'}), 500

    try:
        # OPTIMIZED: Search in cached data
        all_patients = data_cache.get('patients_all', lambda: patients_sheet.get_all_values())
        
        row = None
        if len(all_patients) > 1:
            for r in all_patients[1:]:
                if len(r) > 0 and str(r[0]) == str(patient_id):
                    row = r
                    break
        
        if row:
            # Check if password hash exists (Column 8 - index 7)
            if len(row) > 7 and row[7]:
                stored_hash = row[7]
                if check_password_hash(stored_hash, password):
                    session['patient_id'] = patient_id
                    session['patient_name'] = row[1]
                    return jsonify({'success': True})
                else:
                    return jsonify({'success': False, 'message': 'Invalid credentials'}), 401
            else:
                return jsonify({'success': False, 'message': 'Account not activated. Please sign up first.'}), 401
        else:
            return jsonify({'success': False, 'message': 'Patient ID not found'}), 404
            
    except Exception as e:
        print(f"Patient login error: {e}")
        return jsonify({'success': False, 'message': 'Login failed'}), 500

@app.route('/patient/signup', methods=['GET', 'POST'])
def patient_signup_page():
    if request.method == 'GET':
        return render_template('patient_signup.html')
        
    data = request.get_json()
    patient_id = data.get('patient_id')
    password = data.get('password')
    
    if not patients_sheet:
        return jsonify({'success': False, 'message': 'Database error'}), 500
        
    try:
        # Find patient - OPTIMIZED: Search in cache first to check existence
        # But for WRITE, we need the actual cell to update.
        # Strategy: Use cache to validate ID, then use find() only if valid to get cell location for update.
        # This saves 1 API call if invalid.
        
        all_patients = data_cache.get('patients_all', lambda: patients_sheet.get_all_values())
        found = False
        for r in all_patients[1:]:
            if len(r) > 0 and str(r[0]) == str(patient_id):
                found = True
                # Check if already registered (in cache)
                if len(r) > 7 and r[7]:
                    return jsonify({'success': False, 'message': 'Account already exists. Please login.'}), 400
                break
        
        if not found:
             return jsonify({'success': False, 'message': 'Patient ID not found. Please contact admin.'}), 404
             
        # Proceed to update (requires API call)
        try:
            cell = patients_sheet.find(str(patient_id), in_column=1)
            
            # Create password hash
            hashed_pw = generate_password_hash(password)
            
            # Update patient row with password hash (Column 8)
            patients_sheet.update_cell(cell.row, 8, hashed_pw)
            
            # INVALIDATE CACHE
            data_cache.invalidate('patients_all')
            
            return jsonify({'success': True, 'message': 'Account created successfully'})
            
        except gspread.exceptions.CellNotFound:
             # Should not happen if cache was correct, but possible if race condition
             return jsonify({'success': False, 'message': 'Patient ID not found (DB error).'}), 404
            
    except Exception as e:
        print(f"Patient signup error: {e}")
        return jsonify({'success': False, 'message': 'Signup failed'}), 500

@app.route('/admin/get_messages')
@login_required
def get_messages():
    if not messages_sheet:
        return jsonify({'success': False, 'message': 'Database error'}), 500
        
    patient_id = request.args.get('patient_id')
    if not patient_id:
        return jsonify({'success': False, 'message': 'Patient ID required'}), 400
        
    try:
        # CACHED READ
        all_msgs = data_cache.get('messages_all', lambda: messages_sheet.get_all_records())
        patient_msgs = [m for m in all_msgs if str(m['patient_id']) == str(patient_id)]
        
        return jsonify({'success': True, 'messages': patient_msgs})
    except Exception as e:
        print(f"Error getting messages: {e}")
        return jsonify({'success': False, 'message': 'Error retrieving messages'}), 500

@app.route('/admin/send_message', methods=['POST'])
@login_required
def admin_send_message():
    if not messages_sheet:
        return jsonify({'success': False, 'message': 'Database error'}), 500
        
    try:
        data = request.get_json()
        patient_id = data.get('patient_id')
        content = data.get('content')
        
        if not patient_id or not content:
            return jsonify({'success': False, 'message': 'Missing data'}), 400
            
        # CACHED READ
        all_msgs = data_cache.get('messages_all', lambda: messages_sheet.get_all_records())
        next_id = len(all_msgs) + 1
        
        new_msg = [
            next_id,
            patient_id,
            'admin', # sender
            content,
            datetime.now().strftime('%Y-%m-%d %H:%M:%S')
        ]
        
        messages_sheet.append_row(new_msg)
        
        # INVALIDATE CACHE
        data_cache.invalidate('messages_all')
        
        return jsonify({'success': True})
        
    except Exception as e:
        print(f"Error sending admin message: {e}")
        return jsonify({'success': False, 'message': 'Error sending message'}), 500

if __name__ == '__main__':
    app.run(debug=True)

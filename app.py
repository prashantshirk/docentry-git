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
                
                # Update phone if provided
                if 'phone' in data:
                    patients_sheet.update_cell(cell.row, 4, data['phone'])  # Column 4: phone
                
                # Update address if provided
                if 'address' in data:
                    patients_sheet.update_cell(cell.row, 5, data['address'])  # Column 5: address
                
                # Update problems and last_visit
                patients_sheet.update_cell(cell.row, 6, updated_problems)  # Column 6: problems
                patients_sheet.update_cell(cell.row, 7, datetime.now().strftime('%Y-%m-%d'))  # Column 7: last_visit
                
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

            # Get all records to determine the next patient_id
            all_records = patients_sheet.get_all_records()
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
            
            return jsonify({
                'success': True,
                'message': f"New patient added successfully! Patient ID: {next_id}",
                'patient_id': next_id
            })

    except Exception as e:
        print(f"Error in /add_patient: {str(e)}")
        return jsonify({'success': False, 'message': 'An unexpected server error occurred.'}), 500


@app.route('/get_all_patients')
@login_required
def get_all_patients():
    if not patients_sheet:
        return jsonify({'success': False, 'message': 'Server error: Could not connect to the database.'}), 500
        
    try:
        # Get all values (list of lists) to avoid header issues
        all_values = patients_sheet.get_all_values()
        
        if not all_values or len(all_values) < 2:
             return jsonify({'success': True, 'patients': []})
             
        # Skip header row (index 0)
        # Expected columns: ID, Name, Age, Phone, Address, Problems, Last Visit
        patients = []
        for row in all_values[1:]:
            if not row: continue # Skip empty rows
            # Ensure row has enough columns
            while len(row) < 7:
                row.append("")
                
            patients.append({
                'id': row[0],
                'name': row[1],
                'age': row[2],
                'phone': row[3],
                'address': row[4],
                'problems': row[5],
                'last_visit': row[6]
            })
            
        return jsonify({'success': True, 'patients': patients})
    except Exception as e:
        print(f"Error in /get_all_patients: {str(e)}")
        return jsonify({'success': False, 'message': 'Error retrieving patients'}), 500


@app.route('/delete_patient/<int:patient_id>', methods=['DELETE'])
@login_required
def delete_patient(patient_id):
    if not patients_sheet:
        return jsonify({'success': False, 'message': 'Server error: Could not connect to the database.'}), 500
        
    try:
        # Use get_all_values to find the row index manually
        all_values = patients_sheet.get_all_values()
        
        row_to_delete = -1
        # Iterate to find the row with the matching ID (Column 0)
        # Row indices in gspread are 1-based
        for i, row in enumerate(all_values):
            if len(row) > 0 and str(row[0]) == str(patient_id):
                row_to_delete = i + 1 # 1-based index
                break
        
        if row_to_delete == -1:
            return jsonify({'success': False, 'message': 'Patient not found'}), 404
            
        # Delete the row
        patients_sheet.delete_rows(row_to_delete)
        
        return jsonify({'success': True, 'message': f'Patient ID {patient_id} deleted successfully'})
    except Exception as e:
        print(f"Error in /delete_patient: {str(e)}")
        return jsonify({'success': False, 'message': f'Error deleting patient: {str(e)}'}), 500


from fpdf import FPDF
import io

# ... (existing imports)

@app.route('/dashboard_stats')
@login_required
def dashboard_stats():
    if not patients_sheet:
        return jsonify({'success': False, 'message': 'Server error: Could not connect to the database.'}), 500
        
    try:
        # Use get_all_values for safety
        all_values = patients_sheet.get_all_values()
        # Skip header
        patient_rows = all_values[1:] if all_values and len(all_values) > 1 else []
        
        all_visits = visits_sheet.get_all_records() if visits_sheet else []
        
        total_patients = len(patient_rows)
        
        # --- Stats for Cards ---
        today = datetime.now().strftime('%Y-%m-%d')
        # Last visit is column index 6 (0-based)
        patients_today = sum(1 for row in patient_rows if len(row) > 6 and row[6] == today)
        
        # --- Stats for Charts ---
        # Visits per day (last 7 days)
        from collections import Counter
        
        visit_counts = Counter()
        for v in all_visits:
            # Date format in visits is YYYY-MM-DD HH:MM
            if 'date' in v:
                date_str = v['date'].split(' ')[0]
                visit_counts[date_str] += 1
            
        # Get last 7 days dates
        dates = []
        counts = []
        for i in range(6, -1, -1):
            d = (datetime.now() - pd.Timedelta(days=i)).strftime('%Y-%m-%d')
            dates.append(d)
            counts.append(visit_counts.get(d, 0))
            
        return jsonify({
            'success': True, 
            'total_patients': total_patients,
            'patients_today': patients_today,
            'chart_dates': dates,
            'chart_counts': counts
        })
    except Exception as e:
        print(f"Error in /dashboard_stats: {str(e)}")
        return jsonify({'success': False, 'message': 'Error retrieving stats'}), 500

# --- Appointment Routes ---
@app.route('/book_appointment', methods=['POST'])
@login_required
def book_appointment():
    if not appointments_sheet:
        return jsonify({'success': False, 'message': 'Database error'}), 500
        
    try:
        data = request.get_json()
        # Required: patient_id, date, time
        if not all(k in data for k in ['patient_id', 'date', 'time']):
             return jsonify({'success': False, 'message': 'Missing required fields'}), 400
             
        # Generate ID
        all_appts = appointments_sheet.get_all_records()
        next_id = len(all_appts) + 1
        
        new_appt = [
            next_id,
            data['patient_id'],
            data.get('patient_name', 'Unknown'),
            data['date'],
            data['time'],
            'Scheduled', # Status
            data.get('notes', ''),
            data.get('doctor', ''),
            data.get('issue', '')
        ]
        
        appointments_sheet.append_row(new_appt)
        return jsonify({'success': True, 'message': 'Appointment booked successfully'})
        
    except Exception as e:
        print(f"Error booking appointment: {e}")
        return jsonify({'success': False, 'message': 'Error booking appointment'}), 500

@app.route('/delete_appointment/<int:appt_id>', methods=['DELETE'])
def delete_appointment(appt_id):
    if not appointments_sheet:
        return jsonify({'success': False, 'message': 'Database error'}), 500
    
    try:
        all_appts = appointments_sheet.get_all_records()
        row_to_delete = None
        
        for i, appt in enumerate(all_appts):
            if str(appt['appt_id']) == str(appt_id):
                row_to_delete = i + 2
                break
        
        if row_to_delete:
            appointments_sheet.delete_rows(row_to_delete)
            return jsonify({'success': True, 'message': 'Appointment deleted'})
        else:
            return jsonify({'success': False, 'message': 'Appointment not found'}), 404
            
    except Exception as e:
        print(f"Error deleting appointment: {e}")
        return jsonify({'success': False, 'message': 'Error deleting appointment'}), 500

@app.route('/get_appointments')
@login_required
def get_appointments():
    if not appointments_sheet:
        return jsonify({'success': False, 'message': 'Database error'}), 500
        
    try:
        # Get all appointments
        # In a real app, you might want to filter by date (e.g. >= today)
        records = appointments_sheet.get_all_records()
        
        # Filter for upcoming only? For now let's return all and let frontend sort/filter or just return all.
        # Let's return all for simplicity as requested.
        return jsonify({'success': True, 'appointments': records})
    except Exception as e:
         print(f"Error getting appointments: {e}")
         return jsonify({'success': False, 'message': 'Error retrieving appointments'}), 500

# --- Visit Routes ---
@app.route('/add_visit', methods=['POST'])
@login_required
def add_visit():
    if not visits_sheet or not patients_sheet:
        return jsonify({'success': False, 'message': 'Database error'}), 500
        
    try:
        data = request.get_json()
        patient_id = data.get('patient_id')
        
        if not patient_id or not data.get('diagnosis'):
            return jsonify({'success': False, 'message': 'Patient ID and Diagnosis are required'}), 400
            
        # Generate Visit ID
        all_visits = visits_sheet.get_all_records()
        visit_id = len(all_visits) + 1
        
        # Update Patient Last Visit
        try:
            cell = patients_sheet.find(str(patient_id), in_column=1)
            patients_sheet.update_cell(cell.row, 5, datetime.now().strftime('%Y-%m-%d'))
        except:
            pass # If patient not found, we might still want to record visit? ideally not.
            
        new_visit = [
            visit_id,
            patient_id,
            datetime.now().strftime('%Y-%m-%d %H:%M'),
            data['diagnosis'],
            data.get('prescription', ''),
            data.get('notes', ''),
            session.get('user', 'Unknown') # Doctor name
        ]
        
        visits_sheet.append_row(new_visit)
        return jsonify({'success': True, 'message': 'Visit recorded successfully'})
        
    except Exception as e:
        print(f"Error adding visit: {e}")
        return jsonify({'success': False, 'message': 'Error adding visit'}), 500

@app.route('/get_visits/<int:patient_id>')
@login_required
def get_visits(patient_id):
    if not visits_sheet:
        return jsonify({'success': False, 'message': 'Database error'}), 500
        
    try:
        all_visits = visits_sheet.get_all_records()
        # Filter by patient_id
        patient_visits = [v for v in all_visits if v['patient_id'] == patient_id]
        
        # Sort by date desc
        # patient_visits.sort(key=lambda x: x['date'], reverse=True) # String sort might be enough for ISO-ish dates
        
        return jsonify({'success': True, 'visits': patient_visits})
    except Exception as e:
        print(f"Error getting visits: {e}")
        return jsonify({'success': False, 'message': 'Error retrieving visits'}), 500

# --- Search Route ---
@app.route('/search_patient')
@login_required
def search_patient():
    if not patients_sheet:
        return jsonify({'success': False, 'message': 'Database error'}), 500
        
    query = request.args.get('query', '').lower().strip()
    if not query:
        return jsonify({'success': False, 'message': 'Query required'}), 400
        
    try:
        # Use get_all_values for safety
        all_values = patients_sheet.get_all_values()
        
        if not all_values or len(all_values) < 2:
             return jsonify({'success': True, 'patients': []})
             
        results = []
        
        # Skip header row
        for row in all_values[1:]:
            if not row: continue
            # Ensure row has enough columns
            while len(row) < 7:
                row.append("")
                
            p_id = str(row[0])
            p_name = str(row[1])
            
            # Search by ID (exact) or Name (partial)
            if p_id == query or query in p_name.lower():
                results.append({
                    'id': p_id,
                    'name': p_name,
                    'age': row[2],
                    'phone': row[3],
                    'address': row[4],
                    'problems': row[5],
                    'last_visit': row[6]
                })
                
        return jsonify({'success': True, 'patients': results})
    except Exception as e:
        print(f"Error searching patients: {e}")
        return jsonify({'success': False, 'message': f'Error searching patients: {str(e)}'}), 500

@app.route('/download_prescription/<int:visit_id>')
@login_required
def download_prescription(visit_id):
    if not visits_sheet or not patients_sheet:
        return jsonify({'success': False, 'message': 'Database error'}), 500
        
    try:
        # 1. Find the visit
        all_visits = visits_sheet.get_all_records()
        visit = next((v for v in all_visits if v['visit_id'] == visit_id), None)
        
        if not visit:
            return jsonify({'success': False, 'message': 'Visit not found'}), 404
            
        # 2. Find the patient
        cell = patients_sheet.find(str(visit['patient_id']), in_column=1)
        patient_row = patients_sheet.row_values(cell.row)
        patient_name = patient_row[1]
        
        # 3. Generate PDF
        pdf = FPDF()
        pdf.add_page()
        
        # Header
        pdf.set_font("Arial", 'B', 20)
        pdf.cell(0, 10, "Hospital Prescription", ln=True, align='C')
        pdf.ln(10)
        
        # Patient Info
        pdf.set_font("Arial", size=12)
        pdf.cell(0, 10, f"Patient Name: {patient_name}", ln=True)
        pdf.cell(0, 10, f"Patient ID: {visit['patient_id']}", ln=True)
        pdf.cell(0, 10, f"Date: {visit['date']}", ln=True)
        pdf.cell(0, 10, f"Doctor: {visit['doctor_name']}", ln=True)
        pdf.ln(10)
        
        # Diagnosis & Rx
        pdf.set_font("Arial", 'B', 14)
        pdf.cell(0, 10, "Diagnosis:", ln=True)
        pdf.set_font("Arial", size=12)
        pdf.multi_cell(0, 10, visit['diagnosis'])
        pdf.ln(5)
        
        pdf.set_font("Arial", 'B', 14)
        pdf.cell(0, 10, "Prescription:", ln=True)
        pdf.set_font("Arial", size=12)
        pdf.multi_cell(0, 10, visit['prescription'])
        pdf.ln(5)
        
        if visit.get('notes'):
            pdf.set_font("Arial", 'B', 14)
            pdf.cell(0, 10, "Notes:", ln=True)
            pdf.set_font("Arial", size=12)
            pdf.multi_cell(0, 10, visit['notes'])
            
        # Footer
        pdf.set_y(-30)
        pdf.set_font("Arial", 'I', 8)
        pdf.cell(0, 10, "This is a computer-generated document.", align='C')
        
        # Output
        return send_file(
            io.BytesIO(pdf.output(dest='S').encode('latin-1')),
            mimetype='application/pdf',
            as_attachment=True,
            download_name=f"Prescription_{patient_name}_{visit['date'].split(' ')[0]}.pdf"
        )
        
    except Exception as e:
        print(f"Error generating PDF: {str(e)}")
        return jsonify({'success': False, 'message': 'Error generating PDF'}), 500

@app.route('/download_csv')
@login_required
def download_csv():
    if not patients_sheet:
        return jsonify({'success': False, 'message': 'Database error'}), 500
    
    try:
        import csv
        from io import StringIO
        
        # Get all patient data
        all_data = patients_sheet.get_all_values()
        
        if len(all_data) == 0:
            return jsonify({'success': False, 'message': 'No data to export'}), 404
        
        # Create CSV in memory
        si = StringIO()
        writer = csv.writer(si)
        
        # Write all rows (including header)
        for row in all_data:
            writer.writerow(row)
        
        # Prepare response
        output = si.getvalue()
        si.close()
        
        return send_file(
            io.BytesIO(output.encode('utf-8')),
            mimetype='text/csv',
            as_attachment=True,
            download_name='patients_data.csv'
        )
        
    except Exception as e:
        print(f"Error generating CSV: {str(e)}")
        return jsonify({'success': False, 'message': 'Error generating CSV'}), 500

# --- Patient Portal Routes ---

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
        # Find patient by ID
        cell = patients_sheet.find(str(patient_id), in_column=1)
        row_values = patients_sheet.row_values(cell.row)
        
        # Check if password hash exists (Column 8, index 7)
        if len(row_values) < 8 or not row_values[7]:
             return jsonify({'success': False, 'message': 'Account not activated. Please sign up first.'}), 401
             
        stored_hash = row_values[7]
        
        if check_password_hash(stored_hash, password):
            session['patient_id'] = patient_id
            session['patient_name'] = row_values[1]
            return jsonify({'success': True})
        else:
            return jsonify({'success': False, 'message': 'Invalid credentials'}), 401
            
    except gspread.exceptions.CellNotFound:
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
    phone = data.get('phone')
    password = data.get('password')
    
    if not patients_sheet:
        return jsonify({'success': False, 'message': 'Database error'}), 500
        
    try:
        # Verify Patient ID and Phone
        cell = patients_sheet.find(str(patient_id), in_column=1)
        row_values = patients_sheet.row_values(cell.row)
        
        # Phone is column 4 (index 3)
        stored_phone = row_values[3] if len(row_values) > 3 else ""
        
        if str(phone).strip() != str(stored_phone).strip():
             return jsonify({'success': False, 'message': 'Phone number does not match our records.'}), 400
             
        # Hash password
        hashed_pw = generate_password_hash(password)
        
        # Update password in Column 8
        patients_sheet.update_cell(cell.row, 8, hashed_pw)
        
        return jsonify({'success': True, 'message': 'Account activated successfully! Please login.'})
        
    except gspread.exceptions.CellNotFound:
        return jsonify({'success': False, 'message': 'Patient ID not found'}), 404
    except Exception as e:
        print(f"Patient signup error: {e}")
        return jsonify({'success': False, 'message': 'Signup failed'}), 500

@app.route('/patient/logout')
def patient_logout():
    session.pop('patient_id', None)
    session.pop('patient_name', None)
    return redirect(url_for('patient_login_page'))

@app.route('/patient/dashboard')
@patient_login_required
def patient_dashboard():
    return render_template('patient_dashboard.html')

@app.route('/patient/get_data')
@patient_login_required
def get_patient_data():
    if not patients_sheet or not appointments_sheet or not messages_sheet:
        return jsonify({'success': False, 'message': 'Database error'}), 500
        
    patient_id = session['patient_id']
    
    try:
        # 1. Profile
        cell = patients_sheet.find(str(patient_id), in_column=1)
        p_row = patients_sheet.row_values(cell.row)
        
        profile = {
            'id': p_row[0] if len(p_row) > 0 else '',
            'name': p_row[1] if len(p_row) > 1 else '',
            'age': p_row[2] if len(p_row) > 2 else '',
            'phone': p_row[3] if len(p_row) > 3 else '',
            'address': p_row[4] if len(p_row) > 4 else '',
            'problems': p_row[5] if len(p_row) > 5 else '',
            'last_visit': p_row[6] if len(p_row) > 6 else ''
        }
        
        # 2. Appointments
        all_appts = appointments_sheet.get_all_records()
        my_appts = [a for a in all_appts if str(a['patient_id']) == str(patient_id)]
        
        # 3. Messages
        all_msgs = messages_sheet.get_all_records()
        my_msgs = [m for m in all_msgs if str(m['patient_id']) == str(patient_id)]
        
        return jsonify({
            'success': True,
            'profile': profile,
            'appointments': my_appts,
            'messages': my_msgs
        })
        
    except Exception as e:
        print(f"Error fetching patient data: {e}")
        return jsonify({'success': False, 'message': 'Error fetching data'}), 500

@app.route('/patient/book_appointment', methods=['POST'])
@patient_login_required
def patient_book_appointment():
    # Re-use existing logic but force patient_id from session
    if not appointments_sheet:
        return jsonify({'success': False, 'message': 'Database error'}), 500
        
    try:
        data = request.get_json()
        patient_id = session['patient_id']
        patient_name = session['patient_name']
        
        if not all(k in data for k in ['date', 'time']):
             return jsonify({'success': False, 'message': 'Date and Time are required'}), 400
             
        all_appts = appointments_sheet.get_all_records()
        next_id = len(all_appts) + 1
        
        new_appt = [
            next_id,
            patient_id,
            patient_name,
            data['date'],
            data['time'],
            'Scheduled',
            data.get('notes', 'Booked by Patient'),
            data.get('doctor', ''),
            data.get('issue', '')
        ]
        
        appointments_sheet.append_row(new_appt)
        return jsonify({'success': True, 'message': 'Appointment booked successfully'})
        
    except Exception as e:
        print(f"Error booking appointment: {e}")
        return jsonify({'success': False, 'message': 'Error booking appointment'}), 500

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
            
        all_msgs = messages_sheet.get_all_records()
        next_id = len(all_msgs) + 1
        
        new_msg = [
            next_id,
            session['patient_id'],
            'patient', # sender
            content,
            datetime.now().strftime('%Y-%m-%d %H:%M:%S')
        ]
        
        messages_sheet.append_row(new_msg)
        return jsonify({'success': True})
        
    except Exception as e:
        print(f"Error sending message: {e}")
        return jsonify({'success': False, 'message': 'Error sending message'}), 500

# --- Admin Chat Routes ---

@app.route('/admin/get_chat_threads')
@login_required
def get_chat_threads():
    if not messages_sheet or not patients_sheet:
        return jsonify({'success': False, 'message': 'Database error'}), 500
    
    try:
        all_msgs = messages_sheet.get_all_records()
        # Use get_all_values for patients to avoid header issues if any
        p_values = patients_sheet.get_all_values()
        patient_map = {}
        if len(p_values) > 1:
            for row in p_values[1:]:
                if row: patient_map[str(row[0])] = row[1]
        
        threads = {}
        for m in all_msgs:
            pid = str(m['patient_id'])
            if pid not in threads:
                threads[pid] = {
                    'patient_id': pid,
                    'patient_name': patient_map.get(pid, f'Patient {pid}'),
                    'last_message': '',
                    'timestamp': '',
                    'unread': False
                }
            
            threads[pid]['last_message'] = m['content']
            threads[pid]['timestamp'] = m['timestamp']
            # If last message is from patient, treat as unread/new
            if m['sender'] == 'patient':
                threads[pid]['unread'] = True
            else:
                threads[pid]['unread'] = False
                
        # Convert to list and sort
        thread_list = list(threads.values())
        # Sort by timestamp descending (newest first)
        thread_list.sort(key=lambda x: x['timestamp'], reverse=True)
        
        return jsonify({'success': True, 'threads': thread_list})
        
    except Exception as e:
        print(f"Error getting threads: {e}")
        return jsonify({'success': False, 'message': str(e)}), 500

@app.route('/admin/get_messages/<int:patient_id>')
@login_required
def admin_get_messages(patient_id):
    if not messages_sheet:
        return jsonify({'success': False, 'message': 'Database error'}), 500
        
    try:
        all_msgs = messages_sheet.get_all_records()
        # Filter by patient_id
        chat_history = [m for m in all_msgs if str(m['patient_id']) == str(patient_id)]
        return jsonify({'success': True, 'messages': chat_history})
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
            
        all_msgs = messages_sheet.get_all_records()
        next_id = len(all_msgs) + 1
        
        new_msg = [
            next_id,
            patient_id,
            'admin', # sender
            content,
            datetime.now().strftime('%Y-%m-%d %H:%M:%S')
        ]
        
        messages_sheet.append_row(new_msg)
        return jsonify({'success': True})
        
    except Exception as e:
        print(f"Error sending admin message: {e}")
        return jsonify({'success': False, 'message': 'Error sending message'}), 500

if __name__ == '__main__':
    app.run(debug=True)

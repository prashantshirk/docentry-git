from flask import Flask, render_template, request, jsonify, send_file
import pandas as pd
from datetime import datetime
import os
import gspread
from google.oauth2.service_account import Credentials
import json

app = Flask(__name__)

# --- Google Sheets Configuration for Vercel ---
# This code is designed to run on Vercel by reading the environment variable.

sheet = None  # Initialize sheet to None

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

    sheet = spreadsheet.sheet1
    
    print("--- SUCCESS! --- Successfully connected to Google Sheets.")

except Exception as e:
    # If connection fails, print the error. This helps in debugging.
    print(f"CRITICAL ERROR connecting to Google Sheets: {e}")


# --- Flask Routes ---

@app.route('/')
def home():
    # The frontend remains the same
    return render_template('index.html')

@app.route('/add_patient', methods=['POST'])
def add_patient():
    if not sheet:
        return jsonify({'success': False, 'message': 'Server error: Could not connect to the database.'}), 500

    try:
        data = request.get_json()
        # Use .get() to safely check for patient_id, allowing it to be optional
        patient_id = data.get('patient_id') 

        # --- UPDATE EXISTING PATIENT ---
        if patient_id:
            try:
                # Find the patient's row using their ID in the first column
                cell = sheet.find(str(patient_id), in_column=1)
                
                # Get existing problems from the 4th column ('problems')
                existing_problems = sheet.cell(cell.row, 4).value
                new_problems = data.get('problems', '')
                
                # Combine old and new problems
                # If there are existing problems, add a comma and space before the new ones
                updated_problems = f"{existing_problems}, {new_problems}" if existing_problems else new_problems
                
                # Update the cells in the found row
                sheet.update_cell(cell.row, 4, updated_problems) # Update problems
                sheet.update_cell(cell.row, 5, datetime.now().strftime('%Y-%m-%d')) # Update last_visit date
                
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
            all_records = sheet.get_all_records()
            # The new ID is the number of header rows (1) + number of data rows
            next_id = len(all_records) + 1
            
            # Create the new row to be added
            new_row = [
                next_id,
                data['name'],
                data['age'],
                data['problems'],
                datetime.now().strftime('%Y-%m-%d')
            ]
            
            # Append the new row to the sheet
            sheet.append_row(new_row)
            
            return jsonify({
                'success': True,
                'message': f"New patient added successfully! Patient ID: {next_id}",
                'patient_id': next_id
            })

    except Exception as e:
        print(f"Error in /add_patient: {str(e)}")
        return jsonify({'success': False, 'message': 'An unexpected server error occurred.'}), 500


@app.route('/get_all_patients')
def get_all_patients():
    if not sheet:
        return jsonify({'success': False, 'message': 'Server error: Could not connect to the database.'}), 500
        
    try:
        # Get all records
        all_records = sheet.get_all_records()
        return jsonify({'success': True, 'patients': all_records})
    except Exception as e:
        print(f"Error in /get_all_patients: {str(e)}")
        return jsonify({'success': False, 'message': 'Error retrieving patients'}), 500


@app.route('/delete_patient/<int:patient_id>', methods=['DELETE'])
def delete_patient(patient_id):
    if not sheet:
        return jsonify({'success': False, 'message': 'Server error: Could not connect to the database.'}), 500
        
    try:
        # Find the row corresponding to the patient_id
        cell = sheet.find(str(patient_id), in_column=1)
        
        if not cell:
            return jsonify({'success': False, 'message': 'Patient not found'}), 404
            
        # Delete the row
        sheet.delete_rows(cell.row)
        
        return jsonify({'success': True, 'message': f'Patient ID {patient_id} deleted successfully'})
    except Exception as e:
        print(f"Error in /delete_patient: {str(e)}")
        return jsonify({'success': False, 'message': 'Error deleting patient'}), 500


@app.route('/dashboard_stats')
def dashboard_stats():
    if not sheet:
        return jsonify({'success': False, 'message': 'Server error: Could not connect to the database.'}), 500
        
    try:
        all_records = sheet.get_all_records()
        total_patients = len(all_records)
        
        # Calculate some basic stats
        # For example, patients added today
        today = datetime.now().strftime('%Y-%m-%d')
        patients_today = sum(1 for p in all_records if p.get('last_visit') == today)
        
        return jsonify({
            'success': True, 
            'total_patients': total_patients,
            'patients_today': patients_today
        })
    except Exception as e:
        print(f"Error in /dashboard_stats: {str(e)}")
        return jsonify({'success': False, 'message': 'Error retrieving stats'}), 500


@app.route('/get_patient/<int:patient_id>')
def get_patient(patient_id):
    if not sheet:
        return jsonify({'success': False, 'message': 'Server error: Could not connect to the database.'}), 500
        
    try:
        # Find the row corresponding to the patient_id
        cell = sheet.find(str(patient_id), in_column=1) # Search in the first column for the ID
        
        if not cell:
            return jsonify({'success': False, 'message': 'Patient not found'}), 404
        
        # Get the entire row's data
        patient_row = sheet.row_values(cell.row)
        
        # Return data in the same format as before
        return jsonify({
            'success': True,
            'patient_id': int(patient_row[0]),
            'name': patient_row[1],
            'age': int(patient_row[2]),
            'problems': patient_row[3],
            'last_visit': patient_row[4]
        })

    except Exception as e:
        print(f"Error in /get_patient: {str(e)}")
        return jsonify({'success': False, 'message': 'Error retrieving patient'}), 500


@app.route('/search_patient')
def search_patient():
    if not sheet:
        return jsonify({'success': False, 'message': 'Server error: Could not connect to the database.'}), 500
        
    query = request.args.get('query', '').lower()
    if not query:
        return jsonify({'success': False, 'message': 'Please enter a search query'}), 400
        
    try:
        all_records = sheet.get_all_records()
        matches = []
        
        for patient in all_records:
            # Search by ID (exact match) or Name (partial match)
            if str(patient['id']) == query or query in patient['name'].lower():
                matches.append(patient)
                
        if not matches:
             return jsonify({'success': False, 'message': 'No patients found matching your query'}), 404
             
        return jsonify({'success': True, 'patients': matches})

    except Exception as e:
        print(f"Error in /search_patient: {str(e)}")
        return jsonify({'success': False, 'message': 'Error searching patients'}), 500

@app.route('/download_csv')
def download_csv():
    if not sheet:
        return jsonify({'success': False, 'message': 'Server error: Could not connect to the database.'}), 500
        
    try:
        # Get all data from the sheet
        all_records = sheet.get_all_records()
        
        # Convert to a pandas DataFrame
        df = pd.DataFrame(all_records)
        
        # Prepare the file for sending
        temp_csv = '/tmp/hospital_patients_data.csv' # Use /tmp for Vercel's writable directory
        df.to_csv(temp_csv, index=False)
        
        return send_file(
            temp_csv,
            mimetype='text/csv',
            as_attachment=True,
            download_name='hospital_patients_data.csv'
        )
    except Exception as e:
        print(f"Download error: {str(e)}")
        return jsonify({'success': False, 'message': 'Error downloading CSV file'}), 500

# This part is for local development, which we are no longer doing.
# Vercel will run the app directly.
if __name__ == '__main__':
    app.run(debug=True)

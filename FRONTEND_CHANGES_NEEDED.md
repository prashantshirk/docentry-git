# Frontend Changes Needed for Phone & Address Fields

## 1. Add Input Fields (around line 371)

After the age input field, add these two new fields:

```html
<div class="form-group">
    <label for="phone">Phone Number</label>
    <input type="tel" id="phone" placeholder="Enter phone number">
</div>
<div class="form-group">
    <label for="address">Address</label>
    <textarea id="address" rows="2" placeholder="Enter address"></textarea>
</div>
```

## 2. Update clearInputs() function (around line 479)

Add these two lines:

```javascript
document.getElementById('phone').value = '';
document.getElementById('address').value = '';
```

## 3. Update addOrUpdatePatient() function (around line 490)

After getting the age value, add:

```javascript
const phone = document.getElementById('phone').value;
const address = document.getElementById('address').value;
```

Then in the data object for new patients, add:

```javascript
data.phone = phone;
data.address = address;
```

And for updating patients, add these lines before the fetch:

```javascript
if (phone) data.phone = phone;
if (address) data.address = address;
```

## 4. Update generatePatientCard() function (around line 560)

After the age line, add:

```javascript
<p><strong>Phone:</strong> ${patient.phone || 'N/A'}</p>
<p><strong>Address:</strong> ${patient.address || 'N/A'}</p>
```

## 5. Update loadAllPatients() table headers (around line 790)

Add two new table headers:

```html
<th>Phone</th>
<th>Address</th>
```

And in the table rows, add:

```html
<td>${p.phone || 'N/A'}</td>
<td>${p.address || 'N/A'}</td>
```

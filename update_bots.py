import json

phone = '254740930555'
# Generate a short token based on the phone number
import hashlib
token = f'vg_{hashlib.md5(phone.encode()).hexdigest()[:16]}'
print(f'New token: {token}')
print(f'Token length: {len(token)}')

with open('bots.json', 'r') as f:
    data = json.load(f)

# Remove old session token and add new short one
keys_to_remove = [k for k in data['tokens'] if k.startswith('PYPPPER')]
for k in keys_to_remove:
    del data['tokens'][k]

data['tokens'][token] = {
    'phone': phone,
    'botId': 'master',
    'status': 'LIVE',
    'createdAt': '2026-12-21T17:00:00.000Z',
    'pairedAt': '2026-12-21T17:00:00.000Z'
}
data['phones'][phone] = token

with open('bots.json', 'w') as f:
    json.dump(data, f, indent=2)

print('Updated bots.json with short token')
print(f'Phone: {phone}')
print(f'Token: {token}')
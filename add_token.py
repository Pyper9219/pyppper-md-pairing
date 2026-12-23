import json

# Read SESSION_ID from .env
with open('.env', 'r') as f:
    for line in f:
        if line.startswith('SESSION_ID='):
            session_id = line.split('=', 1)[1].strip()
            break

print(f'SESSION_ID length: {len(session_id)}')
print(f'SESSION_ID starts with: {session_id[:50]}...')

# Update bots.json
with open('bots.json', 'r') as f:
    data = json.load(f)

data['tokens'][session_id] = {
    'phone': '254740930555',
    'botId': 'master',
    'status': 'LIVE',
    'createdAt': '2026-12-21T17:00:00.000Z',
    'pairedAt': '2026-12-21T17:00:00.000Z'
}
data['phones']['254740930555'] = session_id

with open('bots.json', 'w') as f:
    json.dump(data, f, indent=2)

print('Session added to bots.json')
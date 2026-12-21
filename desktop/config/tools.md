# PC판 도구 설명 (기본값 위에 덮는 것만)

## alert_set
Sets a timer: alerts the user with a notification after a time passes (works while the app is running). Use this for "tell me in N minutes", "timer", "remind me in ...". On PC only kind=timer works; sensor conditions (dark, moved, battery, heading, sensor, distance) need the phone app.

### kind
Alert type. On PC always "timer"

## api_location_search
Looks up a place or address by name with OpenStreetMap (internet, the user approves each call) and returns its address and coordinates. On PC there is no GPS, so always pass query; "where am I" cannot be answered.

### query
Place or address to find (required on PC), e.g. "Seoul City Hall"

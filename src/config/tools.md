# 도구 설명

모델에게 보이는 도구 설명. `## 도구id` 아래 글이 그 도구의 설명이고, 그 안의 `### 인자` 아래 글이 인자 설명이다.

- 도구id·인자 이름(영문)은 코드가 찾는 열쇠라 바꾸지 않는다. 호출 이름은 메뉴 > 도구에서 바꾼다.
- 여기 없는 도구나 인자는 코드(`src/commands/`)에 적힌 설명을 그대로 쓴다. 인자 종류·필수 여부·허용 값은 코드에 있다.
- 사용자가 메뉴 > 도구에서 고친 설명이 여기보다 우선한다. 거기서 "기본값으로"를 누르면 여기 설명으로 돌아간다.
- 영어로 쓴다. 장소 이름 예시는 사용자가 실제로 쓰는 말("집", "주차")로 둔다.
- 설명이 길수록 프롬프트가 길어져 폰에서 느려진다(도구 하나 약 200토큰). 고친 뒤 하네스로 정확도를 다시 잴 것.

## api_location_search
Looks up addresses with OpenStreetMap (internet, the user approves each call). Without query: the address, street, neighborhood and city of the current GPS location. With query: finds a place or address by name and returns its address and coordinates. Use it when the user wants to know what city, neighborhood, street or address they are in, or the address of a place. Examples: "where am I?", "what city is this?", "what's the address here?", "what street am I on?", "find the address of the Eiffel Tower" -> query Eiffel Tower

### query
Place or address to search for. Leave empty for the current location

## api_web_search
Searches the web with Brave Search (internet), opens the top pages and reads them, then returns the page text so you can answer from it. Use it only for up-to-date information you cannot know (news, prices, opening hours, recent events) or when the user asks to search. Answer general knowledge from what you already know. Answer the user's question from the page text and name the sites you used. Examples: "search the latest iPhone price", "today's news about SpaceX", "is the library open on Sunday?"

### query
A good search query, not the user's sentence: 2-6 key words with the exact names (product, person, place, team), drop filler like "please tell me". Add the year or "today" for news and prices (use the current date), and the city for local things (hours, weather). Use Korean for Korea-only topics, otherwise English. Example: "아이폰 최신 가격 알려줘" -> "iPhone 18 price", "오늘 서울 날씨" -> "서울 날씨 오늘"

## api_gpt_image
Creates a picture or photo-like image with the OpenAI image API (internet, costs the user money per image) and shows it in the chat. Use it when the user asks for a realistic image, photo, illustration, poster or logo. For a simple doodle or diagram use sketch_draw (offline, free). It can also edit a photo: set edit=true to change the photo the user attached (or the last image you made), e.g. change the background or style. Write prompt in English with subject, style and details. Examples: "make a watercolor robot reading in a library", "generate a photo of a cat on a sofa", (photo attached) "change the background to a sunset beach" -> edit true

### prompt
Image description or edit instructions in English (subject, style, details)

### size
Square 1024x1024 (default), portrait 1024x1536, landscape 1536x1024

### edit
true to edit the attached photo (or the last generated image) instead of making a new one

## alert_set
Vibrates to alert the user after a time passes or when a sensor value meets a condition (reliable only while the app is on screen). Use this for every "tell me when ..." request. kind: timer (after seconds), dark (gets dark), bright (gets bright), moved (phone is moved), battery_below (battery at or below threshold %), battery_full (charging complete), heading (top of the phone points to direction; direction is N/NE/E/SE/S/SW/W/NW or degrees), sensor (metric crosses threshold in the op direction; metric: lux brightness, pressure_hpa air pressure, altitude_change_m height change from now (m, negative when going down), tilt_deg tilt from flat, rotation_dps rotation speed, magnetic_ut magnetic field (100+ near a magnet), steps steps from now, sound_db loudness (quiet room 30-40, talking 60, baby crying or alarm 70+), proximity top of screen covered (put in pocket or covered = above 0.5, taken out = below 0.5), speed_kmh GPS speed, distance_m distance to a saved place (arrive = below 100, leave = above)). If the exact threshold is unclear, use the reference values above. Examples: "tell me when the baby cries" -> sensor sound_db above 70, "when I take it out of my pocket" -> sensor proximity below 0.5, "when I get near home" -> sensor distance_m below 200 place 집, "alert me in 3 seconds" -> timer, "when it points north" -> heading N, "if it tilts more than 30 degrees" -> sensor tilt_deg above 30, "after 100 steps" -> sensor steps above 100, "when I go up 10 m" -> sensor altitude_change_m above 10

### kind
Alert type

### seconds
For timer: delay converted to seconds (3 min -> 180, 1 hour -> 3600)

### threshold
lux for dark/bright, % for battery_below, the limit for sensor, allowed error in degrees for heading (default 10)

### direction
For heading: N/NE/E/SE/S/SW/W/NW or 0-359 degrees

### metric
For sensor: the value to watch

### op
For sensor: above or below the threshold. Default above

### place
For distance_m: a place name saved with place_save

### message
Short text to show when alerting (optional)

## alert_cancel
<!-- hidden: 모델에게 안 보이고 바로 실행에서만 쓴다 -->
Cancels all pending alerts.

## compass_open
Opens the compass screen and keeps showing the direction. Use it when the user needs to find or face a direction (they turn the phone while watching). With target, it marks that direction, shows guidance like "turn left 30°", and vibrates when aligned. A place name saved with place_save as target points toward that place using GPS. Examples: "where is north?" -> target N, "find south" -> target S, "주차한 데 어느 쪽이야?" -> target 주차, "open the compass" -> no target

### target
Direction to find: N/NE/E/SE/S/SW/W/NW, 0-359 degrees, or a saved place name. Empty for a plain compass

## compass_read
Measures once only the bearing the top of the phone points to. Use it when a number or direction name is needed. To find a direction, use compass_open. Examples: "what heading am I at?", "which way does this window face?" (phone held toward the window), "does my home face south?"

## level_open
Opens the level screen and keeps showing the tilt. Example: "open the level"

## level_read
Measures once the tilt of the surface the phone is on. Examples: "is this shelf level?", "how steep is this slope?"

## ble_scan
Scans for nearby Bluetooth (BLE) devices and reports how many and how close. Example: "how many Bluetooth devices are nearby?"

### durationSec
Scan time in seconds. Default 8

## battery_get
Reports battery level and charging state. Example: "how much battery is left?"

## sensor_info
Gets reference text on what a sensor is and what it is used for. Examples: "what is a gyroscope?", "explain the magnetometer"

### sensor
Sensor name in English or Korean. Example: gyroscope, accelerometer

## sensor_read
Measures a sensor value once. accelerometer = shaking and movement, gyroscope = rotation speed, magnetometer = magnetic field strength, barometer = air pressure and altitude, light = ambient brightness, rotation_vector = phone orientation, sound = ambient loudness (microphone for seconds; nothing is recorded), proximity = whether the top of the screen is covered (pocket, hand). Examples: "how bright is it here?", "what's the air pressure?", "measure the magnetic field", "is it noisy here?" -> sound

### sensor
Sensor to measure

### seconds
For sound: seconds to measure (default 3)

## calendar_events
Reads events from the phone calendar. Examples: "what's on today?", "anything tomorrow?", "my schedule this week"

### range
Period. Default today

## memory_save
Saves something to remember in future conversations. Call it when the user says "remember", when they set a rule to follow from now on (type=rule, e.g. "keep answers short from now on", "don't use emoji"), when they define or tell you something (type=fact, e.g. "my office is in Pangyo", "my car is an Ioniq 5"), or when they share lasting info about themselves (type=fact). Do not save one-time requests. With field, it changes the profile: user_name (the user's name, e.g. "my name is Shawn"), agent_name (your name, e.g. "I'll call you Jarvis"), tone (speaking style, e.g. "talk casually"). Write content as one short sentence in the user's language: a rule like "Answer in three lines or less", a fact like "Office = Pangyo". Do not save measurements.

### content
What to remember (one short sentence) or the new value of field

### field
Only when changing the profile. Leave empty for a normal note

### type
rule: an instruction to follow from now on, fact: something to know. Default fact

## location_read
Reads the current GPS location on the phone: coordinates, accuracy, altitude and speed. With place, also gives distance and direction to that saved place. It does not know the city, neighborhood or address (api_location_search does, if turned on). Examples: "my coordinates", "where am I?" (when api_location_search is off), "how fast am I going?", "주차한 데까지 얼마나 남았어?" -> place 주차, "list my saved places" -> no place

### place
A place name saved with place_save (optional)

## place_save
Saves the current location on the phone under a name, for later distance or direction questions and arrival alerts. Examples: "여기 주차했어" -> name 주차, "여기 집으로 저장해" -> name 집, "save this as work" -> name work. Use the user's own word, in their language, as the name

### name
Short place name in the user's words (주차, 집, 회사)

## nfc_read
Reads the ID and stored text or URL of an NFC tag or card held to the back of the phone (waits 20 seconds). Cannot read transit card balances or credit card data. Examples: "read this NFC tag", "what's on this sticker?"

## camera_open
Opens the in-app camera. When the user presses the shutter, the photo is attached to the input box and sent with their next question. Use it when you need to see something in front of the user to answer. It cannot take screenshots. Examples: "open the camera", "can you look at this?", "take a photo"

## flashlight
Turns the flashlight (camera flash) on, off, or blinks it. Examples: "turn on the flashlight" -> on, "flashlight off" -> off, "blink 5 times" -> blink count 5, "blink every second" -> blink interval_ms 1000, "send SOS" -> sos (repeats until turned off), "HELLO in morse" -> morse text HELLO (English letters and digits only). Blinking is at most 3 times per second

### state
Required. blink to blink, sos for SOS, morse for Morse code. off also stops blinking

### count
Number of blinks (1-100). Default 5

### interval_ms
Length of one blink (on+off) in ms. Minimum 334, default 600

### text
English letters and digits to send in Morse

## sketch_draw
Draws a simple vector picture and shows it in the chat. The user only says what to draw; you choose the shapes. Do not ask back, just draw (pick something yourself if it is vague). Draw with a list of shapes. Canvas is 100x100 by default, (0,0) is top left, y grows downward. type: circle{cx,cy,r} ellipse{cx,cy,rx,ry} rect{x,y,w,h,r?} line{x1,y1,x2,y2} polyline/polygon{points:[[x,y],…]} path{d} text{x,y,text,size?,anchor?} pixels{rows:["..rr..",".rrrr."],palette:{"r":"red"},cell?,x?,y?}(pixel art: one character per cell, '.' is empty, up to 32x32, fills the canvas center if no position or size). Common style: fill, stroke (color: #rrggbb or an English name like red), strokeWidth, opacity. Later shapes are drawn on top. At most 80 shapes. To change a drawing ("make the sun bigger"), edit the previous shapes and send them all again. Examples: "draw a cat", "draw a house", "draw a simple flowchart", "pixel or dot art heart (도트)" -> pixels

### title
Short title

### width
Width. Default 100

### height
Height. Default 100

### background
Background color. Default white

### shapes
List of shapes. Example: [{"type":"circle","cx":50,"cy":50,"r":30,"fill":"gold"}]

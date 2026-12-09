#include <WiFi.h>
#include <WebServer.h>

// ESP32 classic Dev Module, ADC1 input. Replace with readings from YOUR soil.
const int SENSOR = 34;
const int DRY = 3000;
const int WET = 1450;
const int DRY_THRESHOLD = 30;
const int WET_THRESHOLD = 75;
unsigned long lastSerialReading = 0;
static_assert(DRY != WET, "Choose two distinct calibration values");
WebServer server(80);

const char PAGE[] PROGMEM = R"HTML(
<!doctype html><html lang="th"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Plant Talk AI</title>
<style>body{font:18px system-ui;margin:2rem;background:#ecf5e8;color:#17381e}button{padding:.7em}</style>
<h1>Plant Talk AI</h1>
<p>การตีความข้อมูลความชื้นจากเซนเซอร์</p>
<p id="value" role="status">กำลังอ่านค่า</p>
<button id="speak" disabled>อ่านรายงานภาษาไทย</button>
<script>
let report='';
async function poll(){
  try{
    const response=await fetch('/reading',{cache:'no-store'});
    if(!response.ok)throw Error();
    const {raw,moisture,dryThreshold,wetThreshold}=await response.json();
    const condition=moisture<dryThreshold?'ดินค่อนข้างแห้ง':moisture>wetThreshold?'ดินค่อนข้างชื้น':'ความชื้นอยู่ในช่วงกลาง';
    report=condition+' ความชื้นสัมพัทธ์ '+moisture+' เปอร์เซ็นต์';
    document.querySelector('#value').textContent=report+' (ADC '+raw+')';
    document.querySelector('#speak').disabled=!('speechSynthesis' in window);
  }catch(e){report='';document.querySelector('#value').textContent='อ่านข้อมูลไม่ได้';document.querySelector('#speak').disabled=true;}
  setTimeout(poll,2000);
}
document.querySelector('#speak').onclick=()=>{
  if(!report)return;
  const speech=new SpeechSynthesisUtterance(report);
  speech.lang='th-TH';
  const voice=speechSynthesis.getVoices().find(v=>v.lang.toLowerCase().startsWith('th'));
  if(voice)speech.voice=voice;
  speechSynthesis.cancel();speechSynthesis.speak(speech);
};
poll();
</script></html>
)HTML";

int readSensor() {
  unsigned long sum = 0;
  for (int i = 0; i < 16; ++i) {
    sum += analogRead(SENSOR);
    delayMicroseconds(250);
  }
  return sum / 16;
}

int relativeMoisture(int raw) {
  return constrain(map(raw, DRY, WET, 0, 100), 0, 100);
}

void setup() {
  Serial.begin(115200);
  analogReadResolution(12);
  pinMode(SENSOR, INPUT);
  WiFi.mode(WIFI_AP);
  if (!WiFi.softAP("PlantTalk-Demo", "planttalk2")) {
    Serial.println("Could not start PlantTalk-Demo. Restart the board.");
    return;
  }
  server.on("/", [](){ server.send_P(200, "text/html; charset=utf-8", PAGE); });
  server.on("/reading", [](){
    const int raw = readSensor();
    char json[120];
    snprintf(json, sizeof(json),
             "{\"raw\":%d,\"moisture\":%d,\"dryThreshold\":%d,\"wetThreshold\":%d}",
             raw, relativeMoisture(raw), DRY_THRESHOLD, WET_THRESHOLD);
    server.send(200, "application/json", json);
  });
  server.begin();
  Serial.println(WiFi.softAPIP());
}

void loop() {
  server.handleClient();
  if (millis() - lastSerialReading >= 2000) {
    lastSerialReading = millis();
    const int raw = readSensor();
    Serial.printf("ADC=%d  Relative moisture=%d%%\n", raw, relativeMoisture(raw));
  }
  delay(2);
}

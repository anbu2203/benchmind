// Read-only I2C scan on the board's default pins
export const sketch = `#include <Wire.h>
void setup() {
  Serial.begin(115200);
  Wire.begin();
#ifdef ARDUINO_ARCH_AVR
  Wire.setWireTimeout(3000, true);
#endif
}
void loop() {
  Serial.print("{\\"t\\":\\"i2c\\",\\"sda\\":"); Serial.print((int)SDA);
  Serial.print(",\\"scl\\":"); Serial.print((int)SCL); Serial.print(",\\"addrs\\":[");
  bool first = true;
  for (byte a = 3; a < 0x78; a++) {
    Wire.beginTransmission(a);
    if (Wire.endTransmission() == 0) {
      if (!first) Serial.print(",");
      first = false;
      Serial.print(a);
    }
  }
  Serial.println("]}");
  delay(2000);
}
`
export const hex = a => '0x' + a.toString(16).toUpperCase().padStart(2, '0')
const patterns = () => [
  /(\b(?:begin|LiquidCrystal_I2C\s+\w+)\s*\([^;)]*?)\b(0x[0-7][0-9a-fA-F])\b/g,
  /(#define\s+\w*ADDR\w*\s+)(0x[0-7][0-9a-fA-F])\b/g]
export const declared = code => [...new Set(patterns().flatMap(r => [...code.matchAll(r)].map(m => +m[2])))]
export const patch = (code, from, to) => patterns().reduce((c, r) => c.replace(r, (m, head, a) => +a === from ? head + hex(to) : m), code)

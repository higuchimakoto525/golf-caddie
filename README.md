# ゴルフキャディ（試作版）

グリーンやバンカー、池までの距離と、番手ごとの残り距離を表示し、1打ごとの記録を残すWebアプリです。圏外でも使えます。

- 記録と位置は使っている端末の中だけに保存され、外部へは送信しません。
- 距離には位置情報と地図の誤差が含まれます。

## コースデータ

`course.js` は © OpenStreetMap contributors のデータを加工したもので、[Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/) で提供されます。詳しくは <https://www.openstreetmap.org/copyright>

`hazards.js`（バンカー・池・クリーク）は、国土地理院の[地理院タイル](https://maps.gsi.go.jp/development/ichiran.html)（写真）を加工して作成しました。撮影後に形が変わっている可能性があります。

高低差は、アプリが[地理院タイル](https://maps.gsi.go.jp/development/ichiran.html)（標高タイル、1mメッシュ）を国土地理院のサーバーから直接読み込み、端末の中で計算します。このリポジトリに標高データは含みません。

## スイング

`swing/` は、練習場と家のネット用のスイング記録アプリです。動画は端末の中だけで処理し、送信しません。体の線は [@mediapipe/pose](https://www.npmjs.com/package/@mediapipe/pose)（Apache License 2.0）で測ります。

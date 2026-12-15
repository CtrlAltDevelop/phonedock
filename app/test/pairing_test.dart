import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:phonedock_app/main.dart';

void main() {
  group('Pairing', () {
    final pairing = Pairing(host: '192.168.1.5', port: 8766, id: 'dev 1', token: 'a&b=c');

    test('panelUrl URL-encodes the device id and token', () {
      expect(
        pairing.panelUrl,
        'http://192.168.1.5:8766/panel/?device=dev%201&token=a%26b%3Dc',
      );
    });

    test('survives a JSON round trip', () {
      final restored = Pairing.fromJson(jsonEncode(pairing.toJson()))!;

      expect(restored.host, pairing.host);
      expect(restored.port, pairing.port);
      expect(restored.id, pairing.id);
      expect(restored.token, pairing.token);
    });

    test('fromJson returns null when nothing is stored', () {
      expect(Pairing.fromJson(null), isNull);
    });

    test('fromJson throws on malformed JSON', () {
      expect(() => Pairing.fromJson('{not json'), throwsFormatException);
    });
  });
}

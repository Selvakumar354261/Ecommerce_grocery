import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:chinnu_customer/data/api.dart';

void main() {
  test('backend cookie and csrf are sent; validation is displayed', () async {
    final api =
        Api(
            client: MockClient((r) async {
              expect(r.headers['Cookie'], 'grocery_session=test');
              expect(r.headers['X-CSRF-Token'], 'csrf');
              expect(jsonDecode(r.body)['phone'], '9876543210');
              return http.Response('{"detail":"Invalid contact number"}', 422);
            }),
          )
          ..cookie = 'grocery_session=test'
          ..csrf = 'csrf';
    await expectLater(
      api.call('/orders', method: 'POST', body: {'phone': '9876543210'}),
      throwsA(
        isA<ApiError>().having(
          (e) => e.message,
          'message',
          'Invalid contact number',
        ),
      ),
    );
  });
}

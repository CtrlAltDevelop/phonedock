import 'package:flutter_test/flutter_test.dart';
import 'package:phonedock_app/main.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  testWidgets('shows the discovery screen when nothing is paired', (tester) async {
    SharedPreferences.setMockInitialValues({});

    await tester.pumpWidget(const PhoneDockApp());
    await tester.pump(const Duration(milliseconds: 100));

    expect(find.byType(DiscoveryPage), findsOneWidget);
    expect(find.byType(PanelPage), findsNothing);
  });
}

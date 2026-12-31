import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:chinnu_customer/data/api.dart';
import 'package:chinnu_customer/screens/checkout.dart';

class LocationApi extends Api{
  int calls=0;
  @override Future<dynamic> call(String path,{String method='GET',Map<String,dynamic>? body,String? key})async{calls++;return [];}
}
void main(){
  testWidgets('delivery needs device location and address is labelled optional',(tester)async{
    final api=LocationApi();
    await tester.pumpWidget(MaterialApp(home:CustomerCheckout(api:api,cart:{1:1},products:[{'name':'Rice','variants':[{'id':1,'label':'1 kg','unit':'pack'}]}],signedIn:()=>false,signIn:()async=>false,onPlaced:()async{},onQuantity:(_,_)async{},onRemove:(_)async{})));
    await tester.tap(find.text('Continue to delivery'));await tester.pumpAndSettle();
    expect(find.text('Address / landmark (optional)'),findsOneWidget);
    await tester.scrollUntilVisible(find.text('Find available branches'),200,scrollable:find.byType(Scrollable).first);
    await tester.drag(find.byType(ListView),const Offset(0,-160));await tester.pumpAndSettle();
    await tester.tap(find.text('Find available branches'));await tester.pumpAndSettle();
    expect(find.text('Tap Use my location and allow location access first.'),findsOneWidget);
    expect(api.calls,0);
  });
}

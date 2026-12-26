#include "paper.hpp"
#include <cassert>
#include <iostream>
using namespace gibi;
static bool near(float a,float b,float tol=2e-5f){return std::abs(a-b)<tol;}
int main(){
    for(float h:{.28f,1.f,4.f/3.f,3.2f,4.55f}){
        for(float c:{-1.f,-.7f,0.f,.5f,1.f}){
            for(int step=0;step<=100;++step){
                const Fold fold(step/100.f,c,h);
                assert(near(fold.nx*fold.nx+fold.ny*fold.ny,1.f));
                for(float y:{0.f,h/3.f,h*.9f,h}){
                    auto start=fold.sample(0.f,y);
                    assert(near(start.x,0)&&near(start.y,y)&&near(start.z,0));
                    float length=0;
                    constexpr int N=640;
                    for(int i=1;i<=N;++i){
                        float x=float(i)/N;
                        auto p=fold.sample(x,y);
                        assert(std::isfinite(p.x+p.y+p.z+p.nz));
                        assert(p.z>=0.f && p.z<=.203f && std::abs(p.nz)<=1.f);
                        if(step==0)assert(near(p.x,x)&&near(p.y,y)&&near(p.z,0));
                        if(step==100)assert(near(p.x,-x)&&near(p.y,y)&&near(p.z,0));
                        length+=std::hypot(p.x-start.x,p.y-start.y,p.z-start.z);
                        start=p;
                    }
                    assert(near(length,1.f,.001f));
                }
            }
        }
    }
    for(int i=0;i<18;++i){
        assert(pageStart(i,18,1,false)==i);
        assert(pageStart(i,18,2,false)==(i/2)*2);
        assert(pageStart(i,18,2,true)==(i==0?0:i-(i%2==0)));
    }
    assert(pageStart(100,3,2,false)==2);
    assert(pageStart(-1,1,2,true)==0);
    assert(fittedHeight(390,640,.75f,false)==490);
    assert(fittedHeight(1400,800,1.5f,false)==728);
    assert(!turnCommit(-100,900,200,0));
    assert(!turnCommit(20,900,100,.01f));
    assert(turnCommit(130,900,400,.15f));
    assert(turnCommit(30,900,50,.05f));
    for(int drag=0;drag<=1;drag++){
        assert(near(ease(-.1f,drag),0)&&near(ease(1.1f,drag),1));
        for(int i=1;i<=100;i++)assert(ease(i*.01f,drag)>=ease((i-1)*.01f,drag));
    }
    std::cout<<"OK | curvatura, comprimento do papel, lombada, layout e gestos\n";
}

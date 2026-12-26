#pragma once
#include <cmath>
#include <algorithm>
#include <cstdint>

namespace gibi {
constexpr float pi = 3.14159265358979323846f;
inline float unit(float x) {return std::clamp(x,0.f,1.f);}

// As coordenadas físicas são frações da largura de uma página. A lombada é x=0.
// A dobra segue um arco de cilindro tangente às duas partes planas da folha.
// Esse mapeamento preserva o comprimento do papel no sentido da dobra.
struct Point {float x,y,z,nz;};
struct Fold {
    float height, nx, ny, origin, radius;
    Fold(float progress, float corner, float pageHeight): height(pageHeight) {
        const float t = unit(progress);
        const float remaining = 1.f-t;
        const float slope = std::clamp(corner,-1.f,1.f)*std::min(.79f/height,.38f*height)*remaining*remaining;
        nx = 1.f/std::sqrt(1.f+slope*slope);
        ny = nx*slope;
        const float amplitude = std::sqrt(std::max(0.f,std::sin(pi*t)));
        radius = std::min({.101f*amplitude,.32f*t,.49f*remaining*nx});
        origin = remaining*nx+std::max(0.f,ny*height)-.5f*pi*radius;
    }
    Point sample(float x,float y) const {
        const float d = x*nx+y*ny-origin;
        if(d<=0.f)return {x,y,0.f,1.f};
        if(d>=pi*radius){
            const float delta=pi*radius-2.f*d;
            return {x+nx*delta,y+ny*delta,2.f*radius,-1.f};
        }
        const float theta=d/radius;
        const float nz=std::cos(theta),offset=radius*std::sin(theta)-d;
        return {x+nx*offset,y+ny*offset,radius*(1.f-nz),nz};
    }
};

inline float ease(float age,bool dragged){
    const float u=unit(age);
    return dragged?1.f-std::pow(1.f-u,2.2f):u*u*(3.f-2.f*u);
}
inline int pageStart(int i,int count,int columns,bool cover){
    if(count<=0)return 0;
    i=std::clamp(i,0,count-1);
    if(columns==1||i==0)return i;
    const int first=cover?1:0;
    return first+((i-first)/2)*2;
}
inline int fittedHeight(int w,int h,float aspect,bool focus){
    const int side=w<=570?11:(focus?15:(w>1050?107:(w>760?78:59)));
    const float pad=focus?13.f:(h<=475?14.f:std::clamp(h*.045f,18.f,42.f));
    return std::max(1,int(std::min((w-2*side)/std::max(aspect,.1f),h-2*pad)));
}
inline bool turnCommit(float dx,float width,float elapsed,float progress){
    if(dx<=0.f||width<=0.f)return false;
    return progress>.21f||dx>std::min(115.f,width*.19f)||
           (dx>22.f&&dx/std::max(elapsed,1.f)>.32f);
}
} // namespace gibi
